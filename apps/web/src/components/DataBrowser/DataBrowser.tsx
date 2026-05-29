'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { DataBrowserCard } from './DataBrowserCard';
import { DataBrowserKanban } from './DataBrowserKanban';
import { DataBrowserAiPanel, type AiFieldDescriptor } from './DataBrowserAiPanel';
import { FilterBuilder } from './FilterBuilder';
import { exportToCsv } from './exportCsv';
import { exportToPdf } from './exportPdf';
import { exportToXlsx } from './exportXlsx';
import type {
  BrowserColumn,
  BulkAction,
  ColumnDef,
  DataPage,
  DataParams,
  EmptyStateCta,
  FilterGroup,
  QuickFilterPreset,
  Row,
  RowAction,
  RowDensity,
  RowHighlightRule,
  SummaryConfig,
  ViewMode,
} from './types';
import { useSavedViews } from './useSavedViews';
import { useOnlineStatus } from './useOnlineStatus';
import { useSmartUndo } from './useSmartUndo';
import { VIRTUAL_ROW_HEIGHT, useVirtualRows } from './useVirtualRows';
import { formatCount } from '@/lib/format/datetime';
import { useInfiniteQuery, useQueryClient, type InfiniteData } from '@tanstack/react-query';

// ─── Filter group evaluation (client-side post-filter) ────────────────────────

/**
 * Ordering comparison for range filter conditions.
 *
 * Returns >0 when `raw` sorts after `value`, <0 when before, 0 when equal.
 * Numeric when both operands parse as finite numbers; otherwise a locale
 * string compare so the operators still behave on dates and text instead of
 * silently coercing to `NaN` and dropping every row.
 */
function ordinalCompare(raw: unknown, value: string): number {
  const rawNum = typeof raw === 'number' ? raw : Number(raw);
  const valNum = Number(value);
  const bothNumeric =
    raw !== null &&
    raw !== undefined &&
    raw !== '' &&
    Number.isFinite(rawNum) &&
    Number.isFinite(valNum);
  if (bothNumeric) return rawNum - valNum;
  return String(raw ?? '').localeCompare(value, undefined, { numeric: true });
}

function applyFilterGroups<R extends Row>(rows: R[], groups: FilterGroup[]): R[] {
  if (groups.length === 0) return rows;
  return rows.filter((row) =>
    groups.every((group) => {
      if (group.conditions.length === 0) return true;
      const test = (cond: FilterGroup['conditions'][0]) => {
        const raw = row[cond.field];
        const val = String(raw ?? '').toLowerCase();
        const v = cond.value.toLowerCase();
        switch (cond.op) {
          case 'eq': return val === v;
          case 'neq': return val !== v;
          case 'contains': return val.includes(v);
          case 'not_contains': return !val.includes(v);
          case 'gt': return ordinalCompare(raw, cond.value) > 0;
          case 'gte': return ordinalCompare(raw, cond.value) >= 0;
          case 'lt': return ordinalCompare(raw, cond.value) < 0;
          case 'lte': return ordinalCompare(raw, cond.value) <= 0;
          default: return true;
        }
      };
      return group.operator === 'AND'
        ? group.conditions.every(test)
        : group.conditions.some(test);
    }),
  );
}

// ─── Props ────────────────────────────────────────────────────────────────────

interface Props<R extends Row> {
  moduleId: string;
  title?: string;
  subtitle?: string;
  columns: BrowserColumn<R>[];
  fetchData: (params: DataParams) => Promise<DataPage<R>>;
  rowKey?: keyof R;
  rowActions?: RowAction<R>[];
  bulkActions?: BulkAction[];
  /** Show checkboxes without a built-in bulk toolbar. Use with `onSelectionChange`. */
  showCheckboxes?: boolean;
  /** Called whenever the row selection changes. Receives selected IDs and the matching rows. */
  onSelectionChange?: (ids: string[], rows: R[]) => void;
  onRowClick?: (row: R) => void;
  exportFilename?: string;
  /** Which view mode tabs to show. Default: ['table'] */
  viewModes?: ViewMode[];
  /** Field to group by in kanban view */
  kanbanGroupBy?: string;
  /** Called on inline-edit save and kanban drag-drop */
  onUpdate?: (id: string, updates: Partial<R>) => Promise<void>;
  /** CTA shown in empty state */
  emptyStateCta?: EmptyStateCta;
  onNew?: () => void;
  newLabel?: string;
  /** Available page sizes. Default: [25, 50, 100, 200] */
  pageSizes?: number[];
  /** Sync sort/filters to URL search params */
  syncUrl?: boolean;
  /** Content rendered between the toolbar row and the table (e.g. active filter chips). */
  subToolbar?: React.ReactNode;
  /**
   * Override the generic `DataBrowserCard` rendering when `viewMode === 'card'`.
   * Receives the row plus a context with `selected` + handlers so the custom
   * card can wire selection and clicks consistently with the table view.
   */
  renderCard?: (
    row: R,
    ctx: { selected: boolean; onToggle: () => void; onClick: () => void },
  ) => React.ReactNode;
  quickFilterPresets?: QuickFilterPreset[];
  defaultRowDensity?: RowDensity;
  rowDensity?: RowDensity;
  renderExpandedRow?: (row: R) => React.ReactNode;
  enableGrouping?: boolean;
  groupBy?: string;
  groupByOptions?: Array<{ label: string; value: string }>;
  summaryRow?: SummaryConfig<R> | boolean;
  highlightRules?: RowHighlightRule<R>[];
  enableBulkEdit?: boolean;
  enablePdfExport?: boolean;
  /**
   * Opt-in DataBrowser AI integration. When set, renders the Cmd-K panel
   * (NL → filter, smart columns, smart sort, summary) above the table and
   * loads quality/anomaly badges for the listed fields. The server-side
   * `aiModule` must match a whitelisted entry in `databrowser-stats.service.ts`.
   */
  ai?: {
    module: 'beneficiary';
    fields: AiFieldDescriptor[];
  };
}

// ─── Main component ───────────────────────────────────────────────────────────

const DEFAULT_PAGE_SIZES = [25, 50, 100, 200];

export function DataBrowser<R extends Row>({
  moduleId,
  title,
  subtitle,
  columns: initialColumns,
  fetchData,
  rowKey = 'id',
  rowActions,
  bulkActions,
  showCheckboxes,
  onSelectionChange,
  onRowClick,
  exportFilename,
  viewModes = ['table'],
  kanbanGroupBy,
  onUpdate,
  emptyStateCta,
  onNew,
  newLabel,
  pageSizes = DEFAULT_PAGE_SIZES,
  syncUrl = false,
  renderCard,
  subToolbar,
  quickFilterPresets = [],
  defaultRowDensity = 'normal',
  rowDensity,
  renderExpandedRow,
  enableGrouping = false,
  groupBy,
  groupByOptions = [],
  summaryRow,
  highlightRules = [],
  enableBulkEdit = false,
  enablePdfExport = true,
  ai,
}: Props<R>) {
  const t = useTranslations('dataBrowser');
  const router = useRouter();
  const isOnline = useOnlineStatus();
  const undoStore = useSmartUndo();

  // ── Parse initial state from URL if syncUrl ──
  function readUrl(): {
    sort?: { field: string; dir: 'asc' | 'desc' };
    search?: string;
    filters?: Record<string, unknown>;
  } {
    if (!syncUrl || typeof window === 'undefined') return {};
    const p = new URLSearchParams(window.location.search);
    const sortParam = p.get('_sort');
    const searchParam = p.get('_search') ?? '';
    let sort: { field: string; dir: 'asc' | 'desc' } | undefined;
    if (sortParam) {
      const [field, dir] = sortParam.split(':');
      if (field) sort = { field, dir: (dir ?? 'asc') as 'asc' | 'desc' };
    }
    const filters: Record<string, unknown> = {};
    p.forEach((val, key) => {
      if (!key.startsWith('_')) filters[key] = val;
    });
    return { sort, search: searchParam, filters };
  }

  const [columns, setColumns] = useState<BrowserColumn<R>[]>(initialColumns);
  // URL-derived state starts empty so SSR and the first client render produce
  // identical HTML. readUrl() is applied post-mount by the effect below.
  const [sort, setSort] = useState<{ field: string; dir: 'asc' | 'desc' } | undefined>(undefined);
  const [filters, setFilters] = useState<Record<string, unknown>>({});
  const [filterGroups, setFilterGroups] = useState<FilterGroup[]>([]);
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [pageSize, setPageSize] = useState(pageSizes[0] ?? 25);
  const [openMenu, setOpenMenu] = useState<{ id: string; x: number; y: number } | null>(null);
  const [contextMenu, setContextMenu] = useState<{ x: number; y: number; row: R } | null>(null);
  const [showViewsPanel, setShowViewsPanel] = useState(false);
  const [showColumnPanel, setShowColumnPanel] = useState(false);
  const [showFilterBuilder, setShowFilterBuilder] = useState(false);
  const [viewName, setViewName] = useState('');
  const [viewMode, setViewMode] = useState<ViewMode>(viewModes[0] ?? 'table');
  const [editingCell, setEditingCell] = useState<{ rowId: string; field: string } | null>(null);
  const [editValue, setEditValue] = useState('');
  const [isMobile, setIsMobile] = useState(false);
  const [isRtl, setIsRtl] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [scrollMode, setScrollMode] = useState<'paginate' | 'infinite'>('infinite');
  const [currentPage, setCurrentPage] = useState(0);
  const [internalDensity, setInternalDensity] = useState<RowDensity>(defaultRowDensity);
  const [expandedRows, setExpandedRows] = useState<Set<string>>(new Set());
  const [activeGroupBy, setActiveGroupBy] = useState(groupBy ?? '');
  const [collapsedGroups, setCollapsedGroups] = useState<Set<string>>(new Set());
  const [showBulkEdit, setShowBulkEdit] = useState(false);
  const [bulkEditField, setBulkEditField] = useState('');
  const [bulkEditValue, setBulkEditValue] = useState('');

  const [showFooter, setShowFooter] = useState(true);
  const [showOverflow, setShowOverflow] = useState(false);
  const [showExport, setShowExport] = useState(false);
  const [showGroupByMenu, setShowGroupByMenu] = useState(false);
  const [autoRefresh, setAutoRefresh] = useState(false);
  const [theme, setTheme] = useState<'light' | 'dark'>('light');
  const [summaryRowVisible, setSummaryRowVisible] = useState(true);
  const [showAi, setShowAi] = useState(false);

  const menuRef = useRef<HTMLDivElement>(null);
  const contextMenuRef = useRef<HTMLDivElement>(null);
  const searchDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const density = rowDensity ?? internalDensity;
  const effectiveGroupBy = enableGrouping ? activeGroupBy : '';

  const { views, saveView, deleteView } = useSavedViews(moduleId);

  // ── Apply URL-derived state after mount ──
  // readUrl() reads window.location, which the server can't — running it
  // during render desyncs SSR from the first client render (hydration error).
  // Apply it once, post-mount, instead.
  useEffect(() => {
    if (!syncUrl) return;
    const init = readUrl();
    if (init.sort) setSort(init.sort);
    if (init.filters && Object.keys(init.filters).length > 0) setFilters(init.filters);
    if (init.search) {
      setSearch(init.search);
      setDebouncedSearch(init.search);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ── Debounce search ──
  useEffect(() => {
    if (searchDebounceRef.current) clearTimeout(searchDebounceRef.current);
    searchDebounceRef.current = setTimeout(() => setDebouncedSearch(search), 300);
    return () => {
      if (searchDebounceRef.current) clearTimeout(searchDebounceRef.current);
    };
  }, [search]);

  // ── URL sync ──
  useEffect(() => {
    if (!syncUrl) return;
    const p = new URLSearchParams();
    if (sort) p.set('_sort', `${sort.field}:${sort.dir}`);
    if (debouncedSearch) p.set('_search', debouncedSearch);
    Object.entries(filters).forEach(([k, v]) => {
      if (v !== undefined && v !== '') p.set(k, String(v));
    });
    router.replace(`?${p.toString()}`, { scroll: false });
  }, [sort, filters, debouncedSearch, syncUrl, router]);

  // ── Responsive ──
  useEffect(() => {
    const check = () => setIsMobile(window.innerWidth <= 480);
    check();
    window.addEventListener('resize', check);
    return () => window.removeEventListener('resize', check);
  }, []);

  // ── RTL ──
  useEffect(() => {
    const check = () => setIsRtl(document.documentElement.dir === 'rtl');
    check();
    const obs = new MutationObserver(check);
    obs.observe(document.documentElement, { attributes: true, attributeFilter: ['dir'] });
    return () => obs.disconnect();
  }, []);

  // ── Theme ──
  useEffect(() => {
    document.documentElement.setAttribute('data-mode', theme === 'dark' ? 'dark' : '');
  }, [theme]);

  // ── Data loading (TanStack Query) ──
  const queryClient = useQueryClient();
  const dataQueryKey = useMemo(
    () => [moduleId, 'list', { sort, filters, search: debouncedSearch, pageSize }] as const,
    [moduleId, sort, filters, debouncedSearch, pageSize],
  );
  const dataQuery = useInfiniteQuery({
    queryKey: dataQueryKey,
    queryFn: ({ pageParam }) =>
      fetchData({
        cursor: pageParam,
        limit: pageSize,
        sort,
        filters,
        search: debouncedSearch || undefined,
      }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (lastPage) => lastPage.nextCursor,
  });

  const rows = useMemo(
    () => (dataQuery.data?.pages ?? []).flatMap((p) => p.rows),
    [dataQuery.data],
  );
  const total = dataQuery.data?.pages[0]?.total;
  const loading = dataQuery.isPending || dataQuery.isFetchingNextPage;
  const error = dataQuery.isError
    ? dataQuery.error instanceof Error
      ? dataQuery.error.message
      : t('errorLoad')
    : null;
  const refreshList = useCallback(
    () => void queryClient.invalidateQueries({ queryKey: [moduleId, 'list'] }),
    [queryClient, moduleId],
  );

  // ── Auto-refresh ──
  useEffect(() => {
    if (!autoRefresh) return;
    const id = setInterval(refreshList, 30_000);
    return () => clearInterval(id);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoRefresh]);

  // Reset row selection whenever the result set changes (sort/filter/search).
  useEffect(() => {
    setSelected(new Set());
    setCurrentPage(0);
  }, [dataQueryKey]);

  // Reset page when scroll mode changes.
  useEffect(() => {
    setCurrentPage(0);
  }, [scrollMode]);

  useEffect(() => {
    if (groupBy !== undefined) setActiveGroupBy(groupBy);
  }, [groupBy]);

  // ── Close menus on Escape ──
  useEffect(() => {
    function onKeydown(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        setOpenMenu(null);
        setContextMenu(null);
        setShowColumnPanel(false);
        setShowFilterBuilder(false);
        setShowViewsPanel(false);
        setShowSettings(false);
        setShowOverflow(false);
      }
    }
    document.addEventListener('keydown', onKeydown);
    return () => {
      document.removeEventListener('keydown', onKeydown);
    };
  }, []);

  // ── Sort ──
  function toggleSort(field: string) {
    setSort((prev) => {
      if (prev?.field === field) return { field, dir: prev.dir === 'asc' ? 'desc' : 'asc' };
      return { field, dir: 'asc' };
    });
  }

  // ── Selection ──
  function toggleRow(id: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function toggleAll() {
    const allIds = displayedRows.map((r) => String(r[rowKey]));
    if (selected.size === allIds.length) {
      setSelected(new Set());
    } else {
      setSelected(new Set(allIds));
    }
  }

  // ── Filters ──
  function applyFilter(key: string, value: unknown) {
    setFilters((prev) => {
      if (value === '' || value === undefined || value === null) {
        const next = { ...prev };
        delete next[key];
        return next;
      }
      return { ...prev, [key]: value };
    });
  }

  // ── Saved views ──
  function applyView(viewId: string) {
    const view = views.find((v) => v.id === viewId);
    if (!view) return;
    setFilters(view.filters);
    setSort(view.sort);
    setColumns((prev) =>
      prev.map((c) => ({ ...c, hidden: view.hiddenColumns.includes(c.key) })),
    );
    setShowViewsPanel(false);
  }

  function handleSaveView() {
    if (!viewName.trim()) return;
    saveView({
      name: viewName.trim(),
      filters,
      sort,
      hiddenColumns: columns.filter((c) => c.hidden).map((c) => c.key),
    });
    setViewName('');
    setShowViewsPanel(false);
  }

  // ── Column controls ──
  function toggleColumnVisibility(key: string) {
    setColumns((prev) => prev.map((c) => (c.key === key ? { ...c, hidden: !c.hidden } : c)));
  }

  function toggleColumnPin(key: string) {
    setColumns((prev) =>
      prev.map((c) => (c.key === key ? { ...c, pinned: c.pinned === 'left' ? false : 'left' } : c)),
    );
  }

  function moveColumn(key: string, direction: -1 | 1) {
    setColumns((prev) => {
      const index = prev.findIndex((c) => c.key === key);
      const target = index + direction;
      if (index < 0 || target < 0 || target >= prev.length) return prev;
      const next = [...prev];
      const [moved] = next.splice(index, 1);
      if (!moved) return prev;
      next.splice(target, 0, moved);
      return next;
    });
  }

  function startColumnResize(e: React.MouseEvent, key: string) {
    e.preventDefault();
    e.stopPropagation();
    const startX = e.clientX;
    const col = columns.find((c) => c.key === key);
    const startWidth = typeof col?.width === 'number' ? col.width : e.currentTarget.parentElement?.clientWidth ?? 160;
    const minWidth = col?.minWidth ?? 72;
    const maxWidth = col?.maxWidth ?? 640;
    const onMove = (event: MouseEvent) => {
      const nextWidth = Math.min(maxWidth, Math.max(minWidth, startWidth + event.clientX - startX));
      setColumns((prev) => prev.map((c) => (c.key === key ? { ...c, width: nextWidth } : c)));
    };
    const onUp = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
      document.body.style.cursor = '';
      document.body.style.userSelect = '';
    };
    document.body.style.cursor = 'col-resize';
    document.body.style.userSelect = 'none';
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  }

  // ── Inline editing ──
  function startEdit(rowId: string, field: string, currentValue: unknown) {
    setEditingCell({ rowId, field });
    setEditValue(currentValue === null || currentValue === undefined ? '' : String(currentValue));
  }

  async function commitEdit(rowId: string, field: string) {
    if (!onUpdate) return;
    setEditingCell(null);
    const prevRow = rows.find((r) => String(r[rowKey]) === rowId);
    const prevValue = prevRow?.[field];
    // Optimistic cache update — patch the row in every loaded page.
    const patchRow = (value: unknown) => {
      queryClient.setQueryData<InfiniteData<DataPage<R>, string | undefined>>(
        dataQueryKey,
        (old) =>
          old
            ? {
                ...old,
                pages: old.pages.map((pg) => ({
                  ...pg,
                  rows: pg.rows.map((r) =>
                    String(r[rowKey]) === rowId ? { ...r, [field]: value } : r,
                  ),
                })),
              }
            : old,
      );
    };
    patchRow(editValue);
    try {
      await onUpdate(rowId, { [field]: editValue } as Partial<R>);
      refreshList();
    } catch {
      patchRow(prevValue);
      undoStore.push(`Revert edit on ${field}`, () => {});
    }
  }

  async function applyBulkEdit() {
    if (!onUpdate || !bulkEditField || selected.size === 0) return;
    await Promise.all([...selected].map((id) => onUpdate(id, { [bulkEditField]: bulkEditValue } as Partial<R>)));
    setShowBulkEdit(false);
    setBulkEditField('');
    setBulkEditValue('');
    setSelected(new Set());
    refreshList();
  }

  function copyRowsToClipboard() {
    const selectedRows = displayedRows.filter((row) => selected.has(String(row[rowKey])));
    const rowsToCopy = selectedRows.length > 0 ? selectedRows : displayedRows;
    const headers = visibleCols.map((c) => c.header).join('\t');
    const body = rowsToCopy
      .map((row) => visibleCols.map((c) => String(row[c.key] ?? '')).join('\t'))
      .join('\n');
    void navigator.clipboard?.writeText([headers, body].filter(Boolean).join('\n'));
  }

  // ── Derived state ──
  const pageRows = scrollMode === 'paginate'
    ? (dataQuery.data?.pages[currentPage]?.rows ?? [])
    : rows;
  const displayedRows = applyFilterGroups(pageRows, filterGroups);

  // ── Keyboard shortcuts ──
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key === 'k') {
        e.preventDefault();
        setShowAi((v) => !v);
      }
      if ((e.metaKey || e.ctrlKey) && e.key === 'c' && selected.size > 0) {
        const tag = (document.activeElement as HTMLElement)?.tagName;
        if (!['INPUT', 'TEXTAREA', 'SELECT'].includes(tag)) {
          e.preventDefault();
          copyRowsToClipboard();
        }
      }
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selected]);

  // Pagination helpers
  const loadedPagesCount = dataQuery.data?.pages.length ?? 0;
  const totalPages = total !== undefined ? Math.ceil(total / pageSize) : undefined;
  const canGoPrev = currentPage > 0;
  const canGoNext = currentPage < loadedPagesCount - 1 || !!dataQuery.hasNextPage;

  // Notify parent when selection changes (used by external bulk toolbars).
  // Must come after displayedRows so the ref is always current.
  const displayedRowsRef = useRef(displayedRows);
  displayedRowsRef.current = displayedRows;
  useEffect(() => {
    if (!onSelectionChange) return;
    const ids = [...selected];
    const selectedRowList = displayedRowsRef.current.filter((r) => selected.has(String(r[rowKey])));
    onSelectionChange(ids, selectedRowList);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selected]);

  const visibleCols = columns.filter((c) => !c.hidden);
  const pinnedCols = visibleCols.filter((c) => c.pinned === 'left');
  const unpinnedCols = visibleCols.filter((c) => c.pinned !== 'left');
  const allSelected = displayedRows.length > 0 && selected.size === displayedRows.length;
  const effectiveViewMode: ViewMode = isMobile ? 'card' : viewMode;
  const hasExpandableRows = !!renderExpandedRow;
  const groupedRows = useMemo(() => {
    if (!effectiveGroupBy) return [];
    const groups = new Map<string, R[]>();
    for (const row of displayedRows) {
      const value = String(row[effectiveGroupBy] ?? t('group.unknown'));
      groups.set(value, [...(groups.get(value) ?? []), row]);
    }
    return Array.from(groups.entries()).map(([value, groupRows]) => ({ value, rows: groupRows }));
  }, [displayedRows, effectiveGroupBy, t]);
  const tableRows = effectiveGroupBy ? groupedRows.flatMap((g) => (collapsedGroups.has(g.value) ? [] : g.rows)) : displayedRows;
  const tableItems = effectiveGroupBy
    ? groupedRows.flatMap((group) => [
        { kind: 'group' as const, group },
        ...(collapsedGroups.has(group.value)
          ? []
          : group.rows.map((row) => ({ kind: 'row' as const, row }))),
      ])
    : tableRows.map((row) => ({ kind: 'row' as const, row }));
  const rowHeight = density === 'compact' ? 32 : density === 'comfortable' ? 64 : 48;
  const enableVirtual = effectiveViewMode === 'table' && !effectiveGroupBy && !hasExpandableRows && displayedRows.length > 100;
  const hasCheckboxCol = !!(bulkActions || showCheckboxes || enableBulkEdit);
  const editableColumns = visibleCols.filter((c) => c.editable && onUpdate);
  const summaryCells = useMemo(() => {
    if (!summaryRow) return new Map<string, React.ReactNode>();
    const config = typeof summaryRow === 'object' ? summaryRow : undefined;
    const entries = new Map<string, React.ReactNode>();
    for (const col of visibleCols) {
      const custom = config?.columns?.[col.key];
      if (custom) entries.set(col.key, custom(displayedRows));
      else if (col.editType === 'number' || col.filterType === 'number') {
        const totalValue = displayedRows.reduce((sum, row) => {
          const n = Number(row[col.key]);
          return Number.isFinite(n) ? sum + n : sum;
        }, 0);
        entries.set(col.key, totalValue === 0 ? '' : formatCount(totalValue));
      }
    }
    return entries;
  }, [displayedRows, summaryRow, visibleCols]);
  const colSpan =
    visibleCols.length + (hasCheckboxCol ? 1 : 0) + (hasExpandableRows ? 1 : 0) + (rowActions ? 1 : 0);

  // ── Virtual scroll ──
  const { containerRef, virtualRows, paddingTop, paddingBottom } =
    useVirtualRows(tableRows, enableVirtual, rowHeight);

  const isEmpty = !loading && displayedRows.length === 0;
  const filterCount = filterGroups.reduce((n, g) => n + g.conditions.length, 0);

  // ── Empty state node ──
  const EmptyState = (
    <div className={cl.emptyState}>
      <div className={cl.emptyIcon} aria-hidden="true">
        <span className="pi pi-inbox" style={{ fontSize: 32, color: 'var(--color-muted)' }} />
      </div>
      <p className={cl.emptyText}>{error ? t('errorLoad') : t('noResults')}</p>
      {error && (
        <button type="button" onClick={() => void dataQuery.refetch()} className={cl.retryBtn}>
          {t('retry')}
        </button>
      )}
      {!error && emptyStateCta && (
        <Link href={emptyStateCta.href} className={cl.ctaBtn}>
          {emptyStateCta.label}
        </Link>
      )}
    </div>
  );

  return (
    <div className={cl.root} style={{ direction: isRtl ? 'rtl' : 'ltr' }}>
      {/* ── Offline banner ── */}
      {!isOnline && (
        <div className={cl.offlineBanner} role="status">
          ⚠ {t('offline')}
        </div>
      )}

      {/* ── Error banner ── */}
      {error && (
        <div role="alert" className={cl.errorBanner} style={{ background: '#fef2f2', border: '1px solid #fecaca', color: 'var(--color-danger)' }}>
          <span className="pi pi-exclamation-triangle" />
          {error}
          <button type="button" onClick={() => void dataQuery.refetch()} className={cl.retryInlineBtn} style={{ marginLeft: 'auto' }}>
            {t('retry')}
          </button>
        </div>
      )}

      {(title || onNew) && (
        <div className={cl.header}>
          <div>
            <h2 className={cl.title}>{title}</h2>
            <p className={cl.subtitle}>
              {displayedRows.length} {t('header.shown')}{total ? ` · ${total.toLocaleString()} ${t('header.total')}` : ''}{filterCount > 0 ? ` · ${filterCount} ${filterCount > 1 ? t('header.filtersActive_plural') : t('header.filtersActive')}` : ''}
            </p>
          </div>
          {onNew && (
            <button type="button" onClick={onNew} className={cl.primaryBtn}>
              <span className="pi pi-plus" style={{ fontSize: 12, marginRight: 5 }} />
              {newLabel ?? t('newRecord')}
            </button>
          )}
        </div>
      )}

      {/* ── AI panel (opt-in via `ai` prop, shown on demand) ── */}
      {ai && showAi && (
        <DataBrowserAiPanel
          aiModule={ai.module}
          aiFields={ai.fields}
          columns={columns}
          visibleRows={rows}
          onApplyFilters={setFilterGroups}
          onApplyColumns={(visibleKeys) => {
            const visibleSet = new Set(visibleKeys);
            setColumns((prev) => prev.map((c) => ({ ...c, hidden: !visibleSet.has(c.key) })));
          }}
          onApplySort={setSort}
        />
      )}

      {/* ── Toolbar ── */}
      {isMobile ? (
        <div className={cl.mobileToolbar}>
          {/* Full-width search */}
          <span style={{ position: 'relative', flex: 1 }}>
            <span className="pi pi-search" style={{ position: 'absolute', left: 9, top: '50%', transform: 'translateY(-50%)', color: 'var(--color-muted)', fontSize: 12, pointerEvents: 'none', zIndex: 1 }} />
            <input
              type="search"
              placeholder={t('searchPlaceholder')}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Escape') setSearch(''); }}
              className={cl.searchInput}
              aria-label={t('searchAriaLabel')}
              style={{ paddingLeft: 28, width: '100%' }}
            />
          </span>
          {/* Filters badge button */}
          <button type="button" onClick={() => setShowFilterBuilder(true)}
            className={[cl.toolbarBtnOutlined, filterCount > 0 ? cl.toolbarBtnActive : ''].join(' ')}>
            <span className="pi pi-filter" style={{ fontSize: 12 }} />
            {filterCount > 0 && <span className={cl.badge}>{filterCount}</span>}
          </button>
          {/* Overflow menu */}
          <div className={cl.popoverWrap}>
            <button type="button" className={cl.toolbarBtnOutlined} onClick={() => setShowOverflow((v) => !v)}>
              <span className="pi pi-ellipsis-v" style={{ fontSize: 12 }} />
            </button>
            {showOverflow && (
              <>
                <div style={{ position: 'fixed', inset: 0, zIndex: 198 }} onClick={() => setShowOverflow(false)} />
                <div className={cl.popover} style={{ minWidth: 200, right: 0, zIndex: 199 }}>
                  {[
                    { label: t('columnsBtn'), icon: 'pi-table', fn: () => { setShowColumnPanel(true); setShowOverflow(false); } },
                    { label: 'AI Assistant ⌘K', icon: 'pi-sparkles', fn: () => { setShowAi(true); setShowOverflow(false); } },
                    { label: t('exportCsv'), icon: 'pi-file', fn: () => { if (exportFilename) exportToCsv(exportFilename, columns as ColumnDef[], displayedRows); setShowOverflow(false); } },
                    { label: t('exportXlsx'), icon: 'pi-file-excel', fn: () => { if (exportFilename) void exportToXlsx(exportFilename, columns as ColumnDef[], displayedRows); setShowOverflow(false); } },
                    { label: t('exportPdf'), icon: 'pi-file-pdf', fn: () => { if (exportFilename && enablePdfExport) void exportToPdf(exportFilename, columns as ColumnDef[], displayedRows); setShowOverflow(false); } },
                    { label: t('refresh'), icon: 'pi-refresh', fn: () => { refreshList(); setShowOverflow(false); } },
                    { label: 'Toggle theme', icon: theme === 'dark' ? 'pi-sun' : 'pi-moon', fn: () => { setTheme((v) => v === 'dark' ? 'light' : 'dark'); setShowOverflow(false); } },
                  ].map((item) => (
                    <button key={item.label} type="button" onClick={item.fn} className={cl.menuItem}>
                      <span className={`pi ${item.icon}`} style={{ fontSize: 13, color: 'var(--color-muted)', width: 16, marginRight: 8 }} />
                      {item.label}
                    </button>
                  ))}
                </div>
              </>
            )}
          </div>
        </div>
      ) : (
        <div className={cl.toolbar}>
          {/* ── Left group ── */}
          <div className={cl.toolbarLeft}>
            {/* Search with icon */}
            <span style={{ position: 'relative', display: 'inline-flex', alignItems: 'center' }}>
              <span className="pi pi-search" style={{ position: 'absolute', left: 9, color: 'var(--color-muted)', fontSize: 13, zIndex: 1, pointerEvents: 'none' }} />
              <input
                type="search"
                placeholder={t('searchPlaceholder')}
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Escape') setSearch(''); }}
                className={cl.searchInput}
                aria-label={t('searchAriaLabel')}
              />
              {search && (
                <button type="button" onClick={() => setSearch('')} style={{ position: 'absolute', right: 8, background: 'none', border: 'none', cursor: 'pointer', color: 'var(--color-muted)', fontSize: 14, lineHeight: 1, padding: 0 }}>×</button>
              )}
            </span>

            {/* Filters button */}
            <button type="button" onClick={() => setShowFilterBuilder(true)}
              className={[cl.toolbarBtnOutlined, filterCount > 0 ? cl.toolbarBtnActive : ''].join(' ')}>
              <span className="pi pi-filter" style={{ fontSize: 12 }} />
              {t('filterBtn')}
              {filterCount > 0 && <span className={cl.badge}>{filterCount}</span>}
            </button>

            {/* Columns button */}
            <button type="button" onClick={() => setShowColumnPanel(true)}
              className={cl.toolbarBtnOutlined}>
              <span className="pi pi-table" style={{ fontSize: 12 }} />
              {t('columnsBtn')}
            </button>

            {/* Quick filter presets */}
            {quickFilterPresets.length > 0 && (
              <fieldset className={cl.quickFilters}>
                <legend className="sr-only">{t('quickFiltersAriaLabel')}</legend>
                {quickFilterPresets.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => { setFilters(preset.filters ?? {}); setFilterGroups(preset.filterGroups ?? []); }}
                    className={cl.quickFilterBtn}
                  >
                    {preset.label}
                  </button>
                ))}
              </fieldset>
            )}

            {/* Divider */}
            <span className={cl.toolbarDivider} />

            {/* View mode toggle */}
            <div className={cl.toggleGroup}>
              {(['table', 'card', 'kanban'] as ViewMode[]).filter((m) => viewModes.includes(m) || (m === 'kanban' && kanbanGroupBy)).map((m, i, arr) => {
                const icons: Record<string, string> = { table: 'pi-list', card: 'pi-th-large', kanban: 'pi-server' };
                return (
                  <button key={m} type="button" title={m} onClick={() => setViewMode(m)}
                    style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '5px 9px', border: 'none', borderRight: i < arr.length - 1 ? '1px solid var(--color-border)' : 'none', background: viewMode === m ? 'var(--color-primary)' : 'var(--color-surface)', cursor: 'pointer', color: viewMode === m ? 'var(--color-primary-fg)' : 'var(--color-muted)' }}>
                    <span className={`pi ${icons[m]}`} style={{ fontSize: 12 }} />
                  </button>
                );
              })}
            </div>

            {/* Density toggle */}
            <div className={cl.toggleGroup}>
              {([['compact', 'pi-minus'], ['normal', 'pi-bars'], ['comfortable', 'pi-align-justify']] as [RowDensity, string][]).map(([d, icon], i) => (
                <button key={d} type="button" title={d} onClick={() => setInternalDensity(d)}
                  style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '5px 8px', border: 'none', borderRight: i < 2 ? '1px solid var(--color-border)' : 'none', background: density === d ? 'rgba(37,99,235,0.08)' : 'var(--color-surface)', cursor: 'pointer', color: density === d ? 'var(--color-primary)' : 'var(--color-muted)' }}>
                  <span className={`pi ${icon}`} style={{ fontSize: 12 }} />
                </button>
              ))}
            </div>

            {/* Refresh button */}
            <button type="button" onClick={refreshList} className={cl.iconBtn} title={t('refresh')} aria-label={t('refresh')}>
              <span className="pi pi-refresh" style={{ fontSize: 13 }} />
            </button>

            {/* Settings cog dropdown */}
            <div className={cl.popoverWrap}>
              <button type="button" onClick={() => setShowSettings((v) => !v)}
                className={[cl.iconBtn, showSettings ? cl.iconBtnActive : ''].join(' ')}
                title={t('settings.title')} aria-label={t('settings.title')}>
                <span className="pi pi-cog" style={{ fontSize: 13 }} />
              </button>
              {showSettings && (
                <>
                  <div style={{ position: 'fixed', inset: 0, zIndex: 198 }} onClick={() => setShowSettings(false)} />
                  <div className={cl.settingsDropdown}>
                    <div className={cl.settingsSectionTitle}>{t('settings.scrollMode')}</div>
                    {([['paginate', 'pi-list', t('settings.paginate')], ['infinite', 'pi-arrow-down', t('settings.infinite')]] as [string, string, string][]).map(([mode, icon, label]) => (
                      <button key={mode} type="button"
                        onClick={() => { setScrollMode(mode as 'paginate' | 'infinite'); setShowSettings(false); }}
                        className={cl.settingsMenuItem}>
                        <span className={`pi ${icon}`} style={{ fontSize: 12, color: 'var(--color-muted)', width: 16 }} />
                        {label}
                        {scrollMode === mode && <span className="pi pi-check" style={{ marginLeft: 'auto', fontSize: 11, color: 'var(--color-primary)' }} />}
                      </button>
                    ))}
                    <div className={cl.settingsDivider} />
                    <div className={cl.settingsSectionTitle}>{t('settings.display')}</div>
                    <button type="button" onClick={() => setSummaryRowVisible((v) => !v)} className={cl.settingsMenuItem}>
                      <span className="pi pi-chart-bar" style={{ fontSize: 12, color: 'var(--color-muted)', width: 16 }} />
                      {t('settings.summaryRow')}
                      {summaryRowVisible && summaryRow && <span className="pi pi-check" style={{ marginLeft: 'auto', fontSize: 11, color: 'var(--color-primary)' }} />}
                    </button>
                    <button type="button" onClick={() => setShowFooter((v) => !v)} className={cl.settingsMenuItem}>
                      <span className="pi pi-eye" style={{ fontSize: 12, color: 'var(--color-muted)', width: 16 }} />
                      {t('settings.footerBar')}
                      {showFooter && <span className="pi pi-check" style={{ marginLeft: 'auto', fontSize: 11, color: 'var(--color-primary)' }} />}
                    </button>
                    <button type="button" onClick={() => setAutoRefresh((v) => !v)} className={cl.settingsMenuItem}>
                      <span className="pi pi-clock" style={{ fontSize: 12, color: 'var(--color-muted)', width: 16 }} />
                      {t('settings.autoRefresh')}
                      {autoRefresh && <span className="pi pi-check" style={{ marginLeft: 'auto', fontSize: 11, color: 'var(--color-primary)' }} />}
                    </button>
                  </div>
                </>
              )}
            </div>
          </div>

          {/* ── Right group ── */}
          <div className={cl.toolbarRight}>
            {/* Group by dropdown */}
            {enableGrouping && groupByOptions.length > 0 && (
              <div className={cl.popoverWrap}>
                <button type="button"
                  onClick={() => { setShowGroupByMenu((v) => !v); setShowExport(false); setShowViewsPanel(false); }}
                  className={[cl.toolbarBtnOutlined, activeGroupBy ? cl.toolbarBtnActive : ''].join(' ')}>
                  <span className="pi pi-sitemap" style={{ fontSize: 12 }} />
                  {activeGroupBy ? `Group by: ${groupByOptions.find((o) => o.value === activeGroupBy)?.label ?? activeGroupBy}` : t('group.none')}
                </button>
                {showGroupByMenu && (
                  <>
                    <div style={{ position: 'fixed', inset: 0, zIndex: 198 }} onClick={() => setShowGroupByMenu(false)} />
                    <div className={cl.popover} style={{ minWidth: 170, right: 0, zIndex: 199 }}>
                      <button type="button" onClick={() => { setActiveGroupBy(''); setCollapsedGroups(new Set()); setShowGroupByMenu(false); }}
                        className={cl.menuItem}>
                        {!activeGroupBy && <span className="pi pi-check" style={{ fontSize: 11, color: 'var(--color-primary)', marginRight: 6 }} />}
                        {t('group.none')}
                      </button>
                      {groupByOptions.map((opt) => (
                        <button key={opt.value} type="button"
                          onClick={() => { setActiveGroupBy(opt.value); setCollapsedGroups(new Set()); setShowGroupByMenu(false); }}
                          className={cl.menuItem} style={{ fontWeight: activeGroupBy === opt.value ? 600 : 400 }}>
                          {activeGroupBy === opt.value && <span className="pi pi-check" style={{ fontSize: 11, color: 'var(--color-primary)', marginRight: 6 }} />}
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </>
                )}
              </div>
            )}

            {/* Summary toggle Σ */}
            {summaryRow !== undefined && (
              <button type="button" onClick={() => setSummaryRowVisible((v) => !v)}
                className={cl.iconBtn}
                style={{ color: summaryRowVisible ? 'var(--color-primary)' : 'var(--color-muted)', fontWeight: 600, fontSize: 16 }}
                title={t('settings.summaryRow')}>
                Σ
              </button>
            )}

            {/* Divider (only if grouping or summary present) */}
            {(enableGrouping || summaryRow !== undefined) && <span className={cl.toolbarDivider} />}

            {/* Saved views */}
            <div className={cl.popoverWrap}>
              <button type="button"
                onClick={() => { setShowViewsPanel((v) => !v); setShowExport(false); setShowGroupByMenu(false); }}
                className={cl.toolbarBtnOutlined}>
                <span className="pi pi-bookmark" style={{ fontSize: 12 }} />
                {t('viewsBtn')}
              </button>
              {showViewsPanel && (
                <>
                  <div style={{ position: 'fixed', inset: 0, zIndex: 198 }} onClick={() => setShowViewsPanel(false)} />
                  <div className={cl.popover} style={{ minWidth: 260, right: 0, zIndex: 199 }}>
                    <div className={cl.viewsPanelRow}>
                      <input type="text" placeholder={t('view.namePlaceholder')} value={viewName} onChange={(e) => setViewName(e.target.value)} className={cl.viewNameInput} />
                      <button type="button" onClick={handleSaveView} disabled={!viewName.trim()} className={cl.toolbarBtn}>{t('view.saveCurrent')}</button>
                    </div>
                    {views.length > 0 && (
                      <div className={cl.viewsList}>
                        {views.map((v) => (
                          <div key={v.id} className={cl.viewItem}>
                            <button type="button" onClick={() => applyView(v.id)} className={cl.viewNameBtn}>{v.name}</button>
                            <button type="button" onClick={() => deleteView(v.id)} className={cl.viewDeleteBtn} aria-label={t('view.deleteAriaLabel')}>×</button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </>
              )}
            </div>

            {/* Export dropdown */}
            {exportFilename && (
              <div className={cl.popoverWrap}>
                <button type="button"
                  onClick={() => { setShowExport((v) => !v); setShowViewsPanel(false); setShowGroupByMenu(false); }}
                  className={cl.toolbarBtnOutlined}>
                  <span className="pi pi-download" style={{ fontSize: 12 }} />
                  {t('exportBtn')}
                </button>
                {showExport && (
                  <>
                    <div style={{ position: 'fixed', inset: 0, zIndex: 198 }} onClick={() => setShowExport(false)} />
                    <div className={cl.popover} style={{ minWidth: 180, right: 0, zIndex: 199, padding: '4px 0' }}>
                      <button type="button" onClick={() => { exportToCsv(exportFilename, columns as ColumnDef[], displayedRows); setShowExport(false); }} className={cl.menuItem}>
                        <span className="pi pi-file" style={{ fontSize: 12, color: 'var(--color-muted)', marginRight: 8 }} />
                        {t('exportCsv')}
                      </button>
                      <button type="button" onClick={() => { void exportToXlsx(exportFilename, columns as ColumnDef[], displayedRows); setShowExport(false); }} className={cl.menuItem}>
                        <span className="pi pi-file-excel" style={{ fontSize: 12, color: 'var(--color-muted)', marginRight: 8 }} />
                        {t('exportXlsx')}
                      </button>
                      {enablePdfExport && (
                        <button type="button" onClick={() => { void exportToPdf(exportFilename, columns as ColumnDef[], displayedRows); setShowExport(false); }} className={cl.menuItem}>
                          <span className="pi pi-file-pdf" style={{ fontSize: 12, color: 'var(--color-muted)', marginRight: 8 }} />
                          {t('exportPdf')}
                        </button>
                      )}
                      <button type="button" onClick={copyRowsToClipboard} className={cl.menuItem}>
                        <span className="pi pi-copy" style={{ fontSize: 12, color: 'var(--color-muted)', marginRight: 8 }} />
                        {t('copyTsv')}
                      </button>
                    </div>
                  </>
                )}
              </div>
            )}

            {/* AI button */}
            {ai && (
              <button type="button"
                onClick={() => setShowAi((v) => !v)}
                className={[cl.toolbarBtnOutlined, showAi ? cl.toolbarBtnActive : ''].join(' ')}
                title="AI Assistant (⌘K)">
                <span className="pi pi-sparkles" style={{ fontSize: 12 }} />
                AI
                <kbd style={{ background: 'var(--color-surface-raised)', border: '1px solid var(--color-border)', borderRadius: 3, padding: '0px 4px', fontSize: 9, marginLeft: 4 }}>⌘K</kbd>
              </button>
            )}

            {/* Divider */}
            <span className={cl.toolbarDivider} />

            {/* Footer toggle */}
            <button type="button" onClick={() => setShowFooter((v) => !v)}
              className={cl.iconBtn}
              title={showFooter ? 'Hide footer' : 'Show footer'}>
              <span className={`pi ${showFooter ? 'pi-chevron-down' : 'pi-chevron-up'}`} style={{ fontSize: 12 }} />
            </button>

            {/* Theme toggle */}
            <button type="button" onClick={() => setTheme((v) => v === 'dark' ? 'light' : 'dark')}
              className={cl.iconBtn}
              title="Toggle theme">
              <span className={`pi ${theme === 'dark' ? 'pi-sun' : 'pi-moon'}`} style={{ fontSize: 12 }} />
            </button>
          </div>
        </div>
      )}

      {subToolbar}

      {filterGroups.some((g) => g.conditions.length > 0) && (
        <div className={cl.filterChipsRow} role="status" style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap', paddingBottom: 8 }}>
          {filterGroups.map((group) =>
            group.conditions.length > 0 ? (
              <span key={group.id} style={{
                display: 'inline-flex', alignItems: 'center', gap: 4,
                padding: '2px 8px 2px 6px', borderRadius: 99, fontSize: 12,
                background: group.operator === 'OR' ? '#f5f3ff' : '#eff6ff',
                border: `1px solid ${group.operator === 'OR' ? '#c4b5fd' : '#bfdbfe'}`,
                color: group.operator === 'OR' ? '#5b21b6' : '#1e40af'
              }}>
                <span style={{ fontWeight: 600, fontSize: 10, textTransform: 'uppercase' as const, opacity: 0.7 }}>{group.operator}</span>
                {group.conditions.reduce<React.ReactNode[]>((acc, c, i) => {
                  const colLabel = columns.find((col) => col.key === c.field)?.header ?? c.field;
                  const el = <span key={c.id}>{colLabel} {c.op} {c.value || '…'}</span>;
                  return i === 0 ? [el] : [...acc, <span key={`sep-${i}`} style={{ opacity: 0.5 }}>{group.operator === 'OR' ? '|' : '·'}</span>, el];
                }, [])}
                <button type="button" onClick={() => setFilterGroups((p) => p.filter((g) => g.id !== group.id))}
                  style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'inherit', fontSize: 13, lineHeight: 1, padding: '0 0 0 2px', opacity: 0.7 }}>×</button>
              </span>
            ) : null
          )}
          <button type="button" onClick={() => setShowFilterBuilder(true)}
            style={{ background: 'none', border: 'none', cursor: 'pointer', fontSize: 12, color: 'var(--color-primary)', textDecoration: 'underline', padding: '0 4px' }}>
            {t('edit')}
          </button>
          <button type="button" onClick={() => setFilterGroups([])}
            style={{ background: 'none', border: 'none', cursor: 'pointer', fontSize: 12, color: 'var(--color-muted)', textDecoration: 'underline', padding: '0 4px' }}>
            {t('clearAll')}
          </button>
        </div>
      )}
      {/* ── Bulk action bar ── */}
      {selected.size > 0 && (bulkActions || (enableBulkEdit && editableColumns.length > 0)) && (
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '7px 12px', background: 'rgba(37,99,235,0.06)', border: '1px solid rgba(37,99,235,0.2)', borderRadius: 'var(--radius)', marginBottom: 6, flexWrap: 'wrap' as const }}>
          <span className="pi pi-check-square" style={{ color: 'var(--color-primary)', fontSize: 14 }} />
          <span style={{ fontSize: 13, fontWeight: 600, color: 'var(--color-primary)' }}>
            {t('bulk.selected', { count: selected.size })}
          </span>
          {(bulkActions ?? []).map((a) => (
            <button key={a.label} type="button"
              onClick={() => void Promise.resolve(a.onClick([...selected])).then(() => { refreshList(); setSelected(new Set()); })}
              className={a.danger ? cl.bulkBtnDanger : cl.bulkBtn}>
              {a.label}
            </button>
          ))}
          {enableBulkEdit && editableColumns.length > 0 && (
            <button type="button" onClick={() => { setBulkEditField(editableColumns[0]?.key ?? ''); setShowBulkEdit(true); }} className={cl.bulkBtn}>
              <span className="pi pi-pencil" style={{ fontSize: 11, marginRight: 4 }} />
              {t('bulk.edit')}
            </button>
          )}
          <span style={{ marginLeft: 'auto', fontSize: 11, color: 'var(--color-muted)', display: 'flex', alignItems: 'center', gap: 5 }}>
            <kbd style={{ background: 'var(--color-surface-raised)', border: '1px solid var(--color-border)', borderRadius: 3, padding: '1px 5px', fontSize: 10 }}>⌘C</kbd>
            {t('bulk.copyHint')}
          </span>
          <button type="button" onClick={() => setSelected(new Set())}
            style={{ background: 'none', border: 'none', cursor: 'pointer', fontSize: 16, color: 'var(--color-muted)', padding: '0 4px', lineHeight: 1 }}
            title={t('bulk.clear')}>×</button>
        </div>
      )}

      {/* ── View renderers ── */}
      {effectiveViewMode === 'kanban' && kanbanGroupBy ? (
        <DataBrowserKanban
          rows={displayedRows}
          columns={visibleCols}
          rowKey={rowKey}
          groupBy={kanbanGroupBy}
          onUpdate={onUpdate}
          onRowClick={onRowClick}
          emptyNode={isEmpty ? EmptyState : undefined}
        />
      ) : effectiveViewMode === 'card' ? (
        renderCard ? (
          <div className="grid gap-4 p-4" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))' }}>
            {isEmpty
              ? EmptyState
              : displayedRows.map((r) => {
                  const id = String(r[rowKey as string]);
                  return (
                    <div key={id}>
                      {renderCard(r, {
                        selected: selected.has(id),
                        onToggle: () => toggleRow(id),
                        onClick: () => onRowClick?.(r),
                      })}
                    </div>
                  );
                })}
          </div>
        ) : (
          <DataBrowserCard
            rows={displayedRows}
            columns={visibleCols}
            rowKey={rowKey}
            selected={selected}
            onSelect={toggleRow}
            onRowClick={onRowClick}
            rowActions={rowActions}
            emptyNode={isEmpty ? EmptyState : undefined}
          />
        )
      ) : (
        <div
          ref={enableVirtual ? containerRef : undefined}
          className={cl.tableWrap}
          style={{ position: 'relative' }}
        >
          {loading && (
            <div style={{ position: 'absolute', top: 0, left: 0, right: 0, height: 3, zIndex: 10, background: 'var(--color-surface)', overflow: 'hidden', borderRadius: '2px 2px 0 0' }}>
              <div style={{ height: '100%', width: '60%', background: 'var(--color-primary)', borderRadius: 2, animation: 'databrowser-progress 1.2s ease-in-out infinite' }} />
            </div>
          )}
          <table className={[cl.table, cl[`table_${density}`]].join(' ')} aria-busy={loading}>
            <caption className="sr-only">
              {title ?? moduleId} — {t('tableCaption', { count: displayedRows.length })}
            </caption>
            <thead>
              <tr>
                {hasCheckboxCol && (
                  <th className={cl.thCheck}>
                    {displayedRows.length > 0 && (
                      <input
                        type="checkbox"
                        checked={allSelected}
                        onChange={toggleAll}
                        aria-label={t('bulk.selectAllAriaLabel')}
                      />
                    )}
                  </th>
                )}
                {hasExpandableRows && <th className={cl.thCheck} aria-label={t('expand.columnAriaLabel')} />}
                {pinnedCols.map((col) => (
                  <th
                    key={col.key}
                    className={`${cl.th} left-0`}
                    style={{ width: col.width, minWidth: col.minWidth, maxWidth: col.maxWidth, cursor: col.sortable ? 'pointer' : 'default' }}
                    onClick={col.sortable ? () => toggleSort(col.key) : undefined}
                    aria-sort={sort?.field === col.key ? (sort.dir === 'asc' ? 'ascending' : 'descending') : 'none'}
                  >
                    <span className={cl.thInner}>
                      {col.header}
                      {sort?.field === col.key && (
                        <span className={cl.sortArrow}>{sort.dir === 'asc' ? ' ↑' : ' ↓'}</span>
                      )}
                    </span>
                    {col.resizable !== false && (
                      <button
                        type="button"
                        className={cl.resizeHandle}
                        onMouseDown={(e) => startColumnResize(e, col.key)}
                        aria-label={t('column.resizeAriaLabel', { column: col.header })}
                      />
                    )}
                  </th>
                ))}
                {unpinnedCols.map((col) => (
                  <th
                    key={col.key}
                    className={cl.th}
                    style={{ width: col.width, minWidth: col.minWidth, maxWidth: col.maxWidth, cursor: col.sortable ? 'pointer' : 'default' }}
                    onClick={col.sortable ? () => toggleSort(col.key) : undefined}
                    aria-sort={sort?.field === col.key ? (sort.dir === 'asc' ? 'ascending' : 'descending') : 'none'}
                  >
                    <span className={cl.thInner}>
                      {col.header}
                      {sort?.field === col.key && (
                        <span className={cl.sortArrow}>{sort.dir === 'asc' ? ' ↑' : ' ↓'}</span>
                      )}
                    </span>
                    {col.resizable !== false && (
                      <button
                        type="button"
                        className={cl.resizeHandle}
                        onMouseDown={(e) => startColumnResize(e, col.key)}
                        aria-label={t('column.resizeAriaLabel', { column: col.header })}
                      />
                    )}
                  </th>
                ))}
                {rowActions && <th className={cl.th} />}
              </tr>
            </thead>
            <tbody>
              {enableVirtual && paddingTop > 0 && (
                <tr>
                  <td style={{ height: paddingTop, padding: 0 }} colSpan={colSpan} />
                </tr>
              )}

              {(enableVirtual ? virtualRows.map((row) => ({ kind: 'row' as const, row })) : tableItems).map((item) => {
                if (item.kind === 'group') {
                  const { group } = item;
                  return (
                    <tr key={`group-${group.value}`} className={cl.groupRow}>
                      <td colSpan={colSpan} className={cl.groupCell}>
                        <button
                          type="button"
                          className={cl.groupToggle}
                          onClick={() => {
                            setCollapsedGroups((prev) => {
                              const next = new Set(prev);
                              if (next.has(group.value)) next.delete(group.value);
                              else next.add(group.value);
                              return next;
                            });
                          }}
                          aria-expanded={!collapsedGroups.has(group.value)}
                        >
                          {collapsedGroups.has(group.value) ? '▸' : '▾'} {group.value}
                        </button>
                        <span className={cl.groupCount}>{formatCount(group.rows.length)}</span>
                      </td>
                    </tr>
                  );
                }
                const { row } = item;
                const id = String(row[rowKey]);
                const isSelected = selected.has(id);
                const isExpanded = expandedRows.has(id);
                const highlight = highlightRules.find((rule) => rule.predicate(row));
                return (
                  <Fragment key={id}>
                    <tr
                      className={[cl.tr, isSelected ? cl.trSelected : '', highlight?.className ?? '', onRowClick ? 'cursor-pointer' : 'cursor-default'].join(' ')}
                      style={{ ...(enableVirtual ? { height: rowHeight } : undefined), ...highlight?.style }}
                      onClick={onRowClick ? () => onRowClick(row) : undefined}
                      onContextMenu={rowActions ? (e) => {
                        e.preventDefault();
                        setContextMenu({ x: e.clientX, y: e.clientY, row });
                      } : undefined}
                    >
                      {hasCheckboxCol && (
                        <td
                          className={cl.tdCheck}
                          onClick={(e) => e.stopPropagation()}
                        >
                          <input
                            type="checkbox"
                            checked={isSelected}
                            onChange={() => toggleRow(id)}
                            aria-label={t('bulk.selectRowAriaLabel')}
                          />
                        </td>
                      )}
                      {hasExpandableRows && (
                        <td className={cl.tdCheck} onClick={(e) => e.stopPropagation()}>
                          <button
                            type="button"
                            className={cl.expandBtn}
                            onClick={() => {
                              setExpandedRows((prev) => {
                                const next = new Set(prev);
                                if (next.has(id)) next.delete(id);
                                else next.add(id);
                                return next;
                              });
                            }}
                            aria-expanded={isExpanded}
                            aria-label={isExpanded ? t('expand.collapseAriaLabel') : t('expand.expandAriaLabel')}
                          >
                            {isExpanded ? '▾' : '▸'}
                          </button>
                        </td>
                      )}
                      {pinnedCols.map((col) => (
                        <td
                          key={col.key}
                          className={[cl.td, 'sticky left-0 z-[1]', enableVirtual ? 'overflow-hidden whitespace-nowrap' : ''].join(' ')}
                          style={{ background: isSelected ? 'color-mix(in srgb, var(--color-primary) 6%, var(--color-bg))' : 'var(--color-bg)' }}
                          onClick={col.disableCellEvents ? (e) => e.stopPropagation() : undefined}
                        >
                          <CellContent
                            row={row}
                            col={col}
                            rowId={id}
                            editingCell={editingCell}
                            editValue={editValue}
                            setEditValue={setEditValue}
                            onStartEdit={startEdit}
                            onCommitEdit={commitEdit}
                            onCancelEdit={() => setEditingCell(null)}
                            hasOnUpdate={!!onUpdate}
                          />
                        </td>
                      ))}
                      {unpinnedCols.map((col) => (
                        <td
                          key={col.key}
                          className={[cl.td, enableVirtual ? 'overflow-hidden whitespace-nowrap' : ''].join(' ')}
                          onClick={col.disableCellEvents ? (e) => e.stopPropagation() : undefined}
                        >
                          <CellContent
                            row={row}
                            col={col}
                            rowId={id}
                            editingCell={editingCell}
                            editValue={editValue}
                            setEditValue={setEditValue}
                            onStartEdit={startEdit}
                            onCommitEdit={commitEdit}
                            onCancelEdit={() => setEditingCell(null)}
                            hasOnUpdate={!!onUpdate}
                          />
                        </td>
                      ))}
                      {rowActions && (
                        <td
                          className={cl.tdAction}
                          onClick={(e) => e.stopPropagation()}
                        >
                          <button
                            type="button"
                            className={cl.menuBtn}
                            aria-label={t('rowActionsAriaLabel')}
                            onClick={(e) => {
                              const rect = e.currentTarget.getBoundingClientRect();
                              setOpenMenu((prev) =>
                                prev?.id === id
                                  ? null
                                  : { id, x: rect.right - 140, y: rect.bottom + 4 }
                              );
                            }}
                          >
                            ⋮
                          </button>
                        </td>
                      )}
                    </tr>
                    {hasExpandableRows && isExpanded && (
                      <tr className={cl.expandedRow}>
                        <td colSpan={colSpan} className={cl.expandedCell}>
                          {renderExpandedRow?.(row)}
                        </td>
                      </tr>
                    )}
                  </Fragment>
                );
              })}

              {enableVirtual && paddingBottom > 0 && (
                <tr>
                  <td style={{ height: paddingBottom, padding: 0 }} colSpan={colSpan} />
                </tr>
              )}

              {summaryRow && summaryRowVisible && displayedRows.length > 0 && (
                <tr className={cl.summaryRow}>
                  {hasCheckboxCol && <td className={cl.summaryCell} />}
                  {hasExpandableRows && <td className={cl.summaryCell} />}
                  {visibleCols.map((col, index) => (
                    <td key={col.key} className={cl.summaryCell}>
                      {index === 0 && !summaryCells.get(col.key)
                        ? (typeof summaryRow === 'object' ? summaryRow.label : undefined) ?? t('summary.label')
                        : summaryCells.get(col.key)}
                    </td>
                  ))}
                  {rowActions && <td className={cl.summaryCell} />}
                </tr>
              )}

              {isEmpty && (
                <tr>
                  <td colSpan={colSpan} className={cl.emptyCell}>
                    {EmptyState}
                  </td>
                </tr>
              )}

              {!loading && !isEmpty && error && (
                <tr>
                  <td colSpan={colSpan} className={cl.errorCell}>
                    {error}
                    <button
                      type="button"
                      onClick={() => void dataQuery.refetch()}
                      className={cl.retryInlineBtn}
                    >
                      {t('retry')}
                    </button>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* ── Footer ── */}
      {showFooter && (
      <div className={cl.footer}>
        {total !== undefined && (
          <span className={cl.footerCount}>{t('footer.total', { count: formatCount(total) })}</span>
        )}
        {filterGroups.length > 0 && (
          <span className={cl.footerCount}>
            {t('footer.afterFilters', { shown: displayedRows.length, total: rows.length })}
          </span>
        )}

        {scrollMode === 'paginate' && effectiveViewMode !== 'kanban' ? (
          <div className={cl.paginControls}>
            <button
              type="button"
              disabled={!canGoPrev || loading}
              onClick={() => setCurrentPage((p) => p - 1)}
              className={cl.paginBtn}
              aria-label={t('footer.prevPage')}
            >
              ‹
            </button>
            <span className={cl.paginInfo}>
              {currentPage + 1}{totalPages !== undefined ? ` / ${totalPages}` : ''}
            </span>
            <button
              type="button"
              disabled={!canGoNext || loading}
              onClick={() => {
                if (currentPage >= loadedPagesCount - 1 && dataQuery.hasNextPage) {
                  void dataQuery.fetchNextPage().then(() => setCurrentPage((p) => p + 1));
                } else {
                  setCurrentPage((p) => p + 1);
                }
              }}
              className={cl.paginBtn}
              aria-label={t('footer.nextPage')}
            >
              ›
            </button>
          </div>
        ) : (
          dataQuery.hasNextPage && effectiveViewMode !== 'kanban' && (
            <button
              type="button"
              onClick={() => void dataQuery.fetchNextPage()}
              disabled={loading}
              className={cl.loadMore}
            >
              {dataQuery.isFetchingNextPage ? t('loadingEllipsis') : t('loadMore')}
            </button>
          )
        )}

        {loading && rows.length === 0 && (
          <span className={cl.footerLoading}>{t('loadingEllipsis')}</span>
        )}
      </div>
      )}

      {/* ── Row actions menu (Portal) ── */}
      {openMenu && rowActions && typeof document !== 'undefined' && createPortal(
        (() => {
          const row = displayedRows.find(r => String(r[rowKey]) === openMenu.id) 
            || virtualRows.find(r => String(r[rowKey]) === openMenu.id);
          if (!row) return null;
          const visible = rowActions.filter((a) => !a.hidden?.(row));
          if (visible.length === 0) return null;
          return (
            <>
              <div 
                style={{ position: 'fixed', inset: 0, zIndex: 9997 }}
                onClick={(e) => { e.stopPropagation(); setOpenMenu(null); }}
                onContextMenu={(e) => { e.preventDefault(); setOpenMenu(null); }}
              />
              <div
                ref={menuRef}
                className={cl.contextMenu}
                style={{ left: Math.max(0, openMenu.x), top: openMenu.y, zIndex: 9998, position: 'fixed' }}
              >
                {visible.map((a) => (
                  <button
                    key={a.label}
                    type="button"
                    disabled={a.disabled?.(row)}
                    onClick={() => {
                      setOpenMenu(null);
                      void Promise.resolve(a.onClick(row)).then(refreshList);
                    }}
                    className={a.danger ? cl.menuItemDanger : cl.menuItem}
                  >
                    {a.label}
                  </button>
                ))}
                <button type="button" onClick={() => { setShowAi(true); setOpenMenu(null); }} className={cl.menuItem} style={{ borderTop: '1px solid var(--color-border)', marginTop: 2, paddingTop: 6 }}>
                  <span className="pi pi-sparkles" style={{ marginRight: 6, fontSize: 12, color: 'var(--color-primary)' }} />{t('explainWithAi')}
                </button>
              </div>
            </>
          );
        })(),
        document.body
      )}

      {/* ── Right-click context menu ── */}
      {contextMenu && rowActions && typeof document !== 'undefined' && createPortal(
        (() => {
          const visible = rowActions.filter((a) => !a.hidden?.(contextMenu.row));
          if (visible.length === 0) return null;
          return (
            <>
              <div 
                style={{ position: 'fixed', inset: 0, zIndex: 9997 }}
                onClick={(e) => { e.stopPropagation(); setContextMenu(null); }}
                onContextMenu={(e) => { e.preventDefault(); setContextMenu(null); }}
              />
              <div
                ref={contextMenuRef}
                role="menu"
                className={cl.contextMenu}
                style={{ left: contextMenu.x, top: contextMenu.y, zIndex: 9998, position: 'fixed' }}
              >
                {visible.map((a) => (
                  <button
                    key={a.label}
                    type="button"
                    role="menuitem"
                    disabled={a.disabled?.(contextMenu.row)}
                    onClick={() => {
                      setContextMenu(null);
                      void Promise.resolve(a.onClick(contextMenu.row)).then(refreshList);
                    }}
                    className={a.danger ? cl.menuItemDanger : cl.menuItem}
                  >
                    {a.label}
                  </button>
                ))}
                <button type="button" role="menuitem" onClick={() => { setShowAi(true); setContextMenu(null); }} className={cl.menuItem} style={{ borderTop: '1px solid var(--color-border)', marginTop: 2, paddingTop: 6 }}>
                  <span className="pi pi-sparkles" style={{ marginRight: 6, fontSize: 12, color: 'var(--color-primary)' }} />{t('explainWithAi')}
                </button>
              </div>
            </>
          );
        })(),
        document.body
      )}

      {/* ── FilterBuilder modal portal ── */}
      {showFilterBuilder && typeof document !== 'undefined' && createPortal(
        <div className={cl.modalBackdrop} role="presentation" onClick={() => setShowFilterBuilder(false)}>
          <div className={cl.modal} role="dialog" aria-modal="true" aria-label={t('filterBtn')} onClick={(e) => e.stopPropagation()} style={{ maxWidth: 560 }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
              <div className={cl.panelTitle} style={{ margin: 0 }}>{t('filterBtn')}</div>
              <button type="button" onClick={() => setShowFilterBuilder(false)} style={{ background: 'none', border: 'none', cursor: 'pointer', fontSize: 18, color: 'var(--color-muted)', lineHeight: 1 }}>×</button>
            </div>
            <FilterBuilder
              columns={columns.some((c) => c.filterable) ? columns.filter((c) => c.filterable) : columns}
              groups={filterGroups}
              onChange={setFilterGroups}
            />
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 16 }}>
              {filterGroups.length > 0 && (
                <button type="button" onClick={() => setFilterGroups([])} className={cl.clearFilters}>{t('clearFilters')}</button>
              )}
              <button type="button" onClick={() => setShowFilterBuilder(false)} className={cl.bulkBtn}>{t('filterApply')}</button>
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* ── ColumnPanel modal portal ── */}
      {showColumnPanel && typeof document !== 'undefined' && createPortal(
        <div className={cl.modalBackdrop} role="presentation" onClick={() => setShowColumnPanel(false)}>
          <div className={cl.modal} role="dialog" aria-modal="true" aria-label={t('columnsBtn')} onClick={(e) => e.stopPropagation()} style={{ maxWidth: 420 }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
              <div className={cl.panelTitle} style={{ margin: 0 }}>{t('columnsBtn')}</div>
              <button type="button" onClick={() => setShowColumnPanel(false)} style={{ background: 'none', border: 'none', cursor: 'pointer', fontSize: 18, color: 'var(--color-muted)', lineHeight: 1 }}>×</button>
            </div>
            <div className={[cl.columnList, 'max-h-72 overflow-y-auto'].join(' ')}>
              {columns.map((c) => (
                <label key={c.key} className={cl.columnItem}>
                  <input type="checkbox" checked={!c.hidden} onChange={() => toggleColumnVisibility(c.key)} />
                  <span className={cl.columnItemLabel}>{c.header}</span>
                  <span className={cl.columnOrderBtns}>
                    <button type="button" onClick={(e) => { e.preventDefault(); moveColumn(c.key, -1); }} className={cl.pinBtn} aria-label={t('column.moveLeftAriaLabel')}>←</button>
                    <button type="button" onClick={(e) => { e.preventDefault(); moveColumn(c.key, 1); }} className={cl.pinBtn} aria-label={t('column.moveRightAriaLabel')}>→</button>
                  </span>
                  <button type="button" onClick={() => toggleColumnPin(c.key)} className={cl.pinBtn} title={c.pinned === 'left' ? t('column.unpin') : t('column.pinLeft')} aria-label={c.pinned === 'left' ? t('column.unpinAriaLabel') : t('column.pinLeftAriaLabel')}>
                    {c.pinned === 'left' ? '📌' : '📍'}
                  </button>
                </label>
              ))}
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 16 }}>
              <button type="button" onClick={() => setColumns(initialColumns)} className={cl.clearFilters}>{t('column.resetDefaults')}</button>
              <button type="button" onClick={() => setShowColumnPanel(false)} className={cl.bulkBtn}>{t('column.done')}</button>
            </div>
          </div>
        </div>,
        document.body
      )}

      {showBulkEdit && typeof document !== 'undefined' && createPortal(
        <div className={cl.modalBackdrop} role="presentation" onClick={() => setShowBulkEdit(false)}>
          <div
            className={cl.modal}
            role="dialog"
            aria-modal="true"
            aria-label={t('bulk.editDialogTitle')}
            onClick={(e) => e.stopPropagation()}
          >
            <div className={cl.panelTitle}>{t('bulk.editDialogTitle')}</div>
            <label className={cl.filterField}>
              <span className={cl.filterLabel}>{t('bulk.field')}</span>
              <select
                value={bulkEditField}
                onChange={(e) => setBulkEditField(e.target.value)}
                className={cl.filterInput}
              >
                {editableColumns.map((col) => (
                  <option key={col.key} value={col.key}>{col.header}</option>
                ))}
              </select>
            </label>
            <label className={cl.filterField}>
              <span className={cl.filterLabel}>{t('bulk.value')}</span>
              <input
                value={bulkEditValue}
                onChange={(e) => setBulkEditValue(e.target.value)}
                className={cl.filterInput}
              />
            </label>
            <div className={cl.modalActions}>
              <button type="button" onClick={() => setShowBulkEdit(false)} className={cl.toolbarBtn}>
                {t('bulk.cancel')}
              </button>
              <button type="button" onClick={() => void applyBulkEdit()} className={cl.primaryBtn}>
                {t('bulk.apply')}
              </button>
            </div>
          </div>
        </div>,
        document.body,
      )}

      {/* ── Undo toasts ── */}
      <UndoToasts />
    </div>
  );
}

// ─── Cell renderer (handles inline editing) ───────────────────────────────────

interface CellContentProps<R extends Row> {
  row: R;
  col: BrowserColumn<R>;
  rowId: string;
  editingCell: { rowId: string; field: string } | null;
  editValue: string;
  setEditValue: (v: string) => void;
  onStartEdit: (rowId: string, field: string, value: unknown) => void;
  onCommitEdit: (rowId: string, field: string) => Promise<void>;
  onCancelEdit: () => void;
  hasOnUpdate: boolean;
}

function CellContent<R extends Row>({
  row,
  col,
  rowId,
  editingCell,
  editValue,
  setEditValue,
  onStartEdit,
  onCommitEdit,
  onCancelEdit,
  hasOnUpdate,
}: CellContentProps<R>) {
  const tCell = useTranslations('dataBrowser');
  const isEditing = editingCell?.rowId === rowId && editingCell?.field === col.key;

  if (isEditing) {
    if (col.editType === 'select' && col.editOptions) {
      return (
        <select
          value={editValue}
          onChange={(e) => setEditValue(e.target.value)}
          onBlur={() => void onCommitEdit(rowId, col.key)}
          // biome-ignore lint/a11y/noAutofocus: needed for inline editing UX
          autoFocus
          className={cl.editSelect}
          onClick={(e) => e.stopPropagation()}
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              e.stopPropagation();
              onCancelEdit();
            }
          }}
        >
          {col.editOptions.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
      );
    }
    return (
      <input
        type={col.editType === 'number' ? 'number' : 'text'}
        value={editValue}
        onChange={(e) => setEditValue(e.target.value)}
        onBlur={() => void onCommitEdit(rowId, col.key)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') void onCommitEdit(rowId, col.key);
          if (e.key === 'Escape') {
            onCancelEdit();
          }
          e.stopPropagation();
        }}
        // biome-ignore lint/a11y/noAutofocus: needed for inline editing UX
        autoFocus
        className={cl.editInput}
        onClick={(e) => e.stopPropagation()}
      />
    );
  }

  const content = col.render ? col.render(row[col.key], row) : String(row[col.key] ?? '—');

  if (col.editable && hasOnUpdate) {
    return (
      <button
        type="button"
        className={cl.editableCell}
        title={tCell('clickToEdit')}
        onClick={(e) => {
          e.stopPropagation();
          onStartEdit(rowId, col.key, row[col.key]);
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === 'F2') {
            e.preventDefault();
            e.stopPropagation();
            onStartEdit(rowId, col.key, row[col.key]);
          }
        }}
      >
        {content}
      </button>
    );
  }

  return <>{content}</>;
}

// ─── Undo toasts ──────────────────────────────────────────────────────────────

function UndoToasts() {
  const tUndo = useTranslations('dataBrowser');
  const { entries, execute, dismiss } = useSmartUndo();
  if (entries.length === 0) return null;
  return (
    <section className={cl.toastStack} aria-label={tUndo('toast.notificationsAriaLabel')}>
      {entries.map((e) => (
        <div key={e.id} className={cl.toast}>
          <span className={cl.toastLabel}>{e.label}</span>
          <button type="button" onClick={() => execute(e.id)} className={cl.undoBtn}>
            {tUndo('toast.undo')}
          </button>
          <button
            type="button"
            onClick={() => dismiss(e.id)}
            className={cl.dismissBtn}
            aria-label={tUndo('toast.dismissAriaLabel')}
          >
            ×
          </button>
        </div>
      ))}
    </section>
  );
}

// ─── Styles (Tailwind class strings) ─────────────────────────────────────────

const cl: Record<string, string> = {
  root: 'flex flex-col h-full min-h-0',

  offlineBanner: 'bg-amber-100 text-amber-900 border border-amber-300 rounded-[var(--radius)] px-[14px] py-2 text-[13px] mb-2 shrink-0',
  errorBanner: 'flex items-center gap-2 bg-[color-mix(in_srgb,var(--color-danger)_8%,transparent)] border border-[color-mix(in_srgb,var(--color-danger)_25%,transparent)] rounded-[var(--radius)] px-[14px] py-2 text-[13px] text-[var(--color-danger)] mb-2 shrink-0',
  header: 'flex items-start justify-between gap-4 pb-3 shrink-0',
  title: 'm-0 text-[22px] font-semibold tracking-[-0.02em] text-[var(--color-fg)]',
  subtitle: 'm-0 mt-1 text-[13px] text-[var(--color-muted)]',
  primaryBtn: 'bg-[var(--color-primary)] text-[var(--color-primary-fg)] border-0 rounded-[var(--radius)] px-4 py-2 text-[13px] font-semibold cursor-pointer hover:opacity-90',

  toolbar: 'flex items-center gap-2 py-[10px] shrink-0 border-b border-[var(--color-border)] mb-[2px]',
  mobileToolbar: 'flex items-center gap-2 py-[8px] shrink-0',
  toolbarLeft: 'flex items-center gap-2 flex-1 min-w-0',
  searchInput: 'border border-[var(--color-border)] rounded-[var(--radius)] px-[10px] py-[7px] text-sm flex-[0_1_260px] bg-[var(--color-bg)] focus:ring-2 focus:ring-[var(--color-primary)] outline-none min-w-[140px]',
  filterChips: 'flex gap-1.5 flex-wrap items-center',
  chip: 'flex items-center gap-1 bg-[var(--color-surface)] border border-[var(--color-border)] rounded-full px-2 py-0.5 text-xs',
  chipRemove: 'bg-transparent border-0 cursor-pointer p-0 leading-none text-[var(--color-muted)] text-sm',
  clearFilters: 'bg-transparent border-0 cursor-pointer text-xs text-[var(--color-muted)] underline p-0',
  quickFilters: 'flex items-center gap-1.5 flex-wrap border-0 p-0 m-0',
  quickFilterBtn: 'border border-[var(--color-border)] rounded-full bg-[var(--color-surface)] px-3 py-1 text-xs cursor-pointer text-[var(--color-fg)] hover:border-[var(--color-primary)]',
  filterChipsRow: 'flex gap-1.5 flex-wrap items-center py-[6px] px-[2px] shrink-0',
  toolbarRight: 'ml-auto flex gap-1.5 items-center flex-wrap',
  pageSizeSelect: 'border border-[var(--color-border)] rounded-[var(--radius)] px-2 py-[7px] text-xs bg-[var(--color-bg)] cursor-pointer',
  toggleGroup: 'flex items-center border border-[var(--color-border)] rounded-[var(--radius)] overflow-hidden',
  viewToggleGroup: 'flex border border-[var(--color-border)] rounded-[var(--radius)] overflow-hidden p-0 m-0',
  viewToggleBtn: 'bg-[var(--color-bg)] border-0 border-r border-[var(--color-border)] px-[9px] py-[5px] text-sm cursor-pointer leading-none',
  viewToggleBtnActive: 'bg-[var(--color-primary)] text-[var(--color-primary-fg)]',
  toolbarBtn: 'inline-flex items-center gap-[6px] bg-[var(--color-surface)] border border-[var(--color-border)] rounded-[var(--radius)] px-3 py-[6px] text-[13px] cursor-pointer whitespace-nowrap text-[var(--color-fg)] hover:bg-[var(--color-surface-raised)] transition-colors',
  toolbarBtnOutlined: 'inline-flex items-center gap-[5px] bg-[var(--color-bg)] border border-[var(--color-border)] rounded-[var(--radius)] px-[10px] py-[6px] text-[12px] cursor-pointer whitespace-nowrap text-[var(--color-fg)] hover:bg-[var(--color-surface)] transition-colors',
  toolbarBtnActive: '!border-[var(--color-primary)] !text-[var(--color-primary)] hover:!bg-[color-mix(in_srgb,var(--color-primary)_5%,transparent)]',
  toolbarDivider: 'w-px h-5 bg-[var(--color-border)] mx-0.5 shrink-0',
  badge: 'inline-flex items-center justify-center min-w-[16px] h-4 bg-[var(--color-primary)] text-[var(--color-primary-fg)] rounded-full text-[10px] font-bold px-[4px] leading-none',
  iconBtn: 'inline-flex items-center justify-center w-8 h-8 rounded-[var(--radius)] bg-transparent border-0 cursor-pointer text-[var(--color-muted)] hover:bg-[var(--color-surface)] hover:text-[var(--color-fg)] transition-colors',
  iconBtnActive: 'text-[var(--color-primary)] bg-[color-mix(in_srgb,var(--color-primary)_8%,transparent)]',

  settingsSection: 'flex flex-col gap-1.5',
  settingsSectionTitle: 'text-[11px] font-semibold text-[var(--color-muted)] uppercase tracking-[0.05em]',
  settingsOptions: 'flex flex-col gap-1',
  settingsOption: 'flex items-center gap-2 text-[13px] cursor-pointer',
  settingsDropdown: 'absolute right-0 top-full mt-1 z-50 bg-[var(--color-bg)] border border-[var(--color-border)] rounded-[var(--radius)] shadow-[0_8px_24px_rgba(0,0,0,0.14)] py-1 min-w-[200px]',
  settingsDivider: 'h-px bg-[var(--color-border)] my-1',
  settingsMenuItem: 'flex items-center justify-between gap-3 px-[14px] py-[8px] text-[13px] cursor-pointer hover:bg-[var(--color-surface)] text-[var(--color-fg)]',

  panel: 'border border-[var(--color-border)] rounded-[var(--radius)] p-3 mb-2 bg-[var(--color-bg)] flex flex-col gap-2 shrink-0',
  panelTitle: 'text-[13px] font-semibold mb-2 text-[var(--color-fg)]',
  popoverWrap: 'relative',
  popover: 'absolute right-0 top-full mt-2 z-50 bg-[var(--color-bg)] border border-[var(--color-border)] rounded-[var(--radius)] shadow-[0_8px_32px_rgba(0,0,0,0.16)] p-3 flex flex-col gap-2 min-w-[200px]',
  columnList: 'flex flex-col gap-1',
  columnItem: 'flex items-center gap-2 cursor-pointer text-[13px]',
  columnItemLabel: 'flex-1',
  columnOrderBtns: 'inline-flex gap-1',
  pinBtn: 'bg-transparent border-0 cursor-pointer p-0 text-sm leading-none opacity-60',

  viewsPanelRow: 'flex gap-2',
  viewNameInput: 'flex-1 border border-[var(--color-border)] rounded-[var(--radius)] px-[10px] py-[5px] text-[13px]',
  viewsList: 'flex flex-col gap-1',
  viewItem: 'flex items-center gap-2',
  viewNameBtn: 'bg-transparent border-0 cursor-pointer text-[13px] text-[var(--color-primary)] underline p-0 flex-1 text-left',
  viewDeleteBtn: 'bg-transparent border-0 cursor-pointer text-[var(--color-muted)] text-sm p-0',

  filterBar: 'flex gap-3 flex-wrap py-2 border-t border-[var(--color-border)] shrink-0',
  filterField: 'flex flex-col gap-0.5',
  filterLabel: 'text-[11px] font-semibold text-[var(--color-muted)] uppercase tracking-[0.05em]',
  filterInput: 'border border-[var(--color-border)] rounded-[var(--radius)] px-2 py-1 text-[13px] min-w-[120px]',

  bulkBar: 'flex items-center gap-2.5 px-3 py-2 bg-[color-mix(in_srgb,var(--color-primary)_8%,transparent)] rounded-[var(--radius)] mb-1 shrink-0',
  bulkCount: 'text-[13px] font-semibold',
  bulkBtn: 'bg-[var(--color-surface)] border border-[var(--color-border)] rounded-[var(--radius)] px-3 py-1 text-[13px] cursor-pointer',
  bulkBtnDanger: 'bg-[var(--color-danger)] text-white border-0 rounded-[var(--radius)] px-3 py-1 text-[13px] cursor-pointer',
  bulkClear: 'bg-transparent border-0 cursor-pointer text-[13px] text-[var(--color-muted)] ml-auto p-0',

  tableWrap: 'flex-1 min-h-0 overflow-auto border border-[var(--color-border)] rounded-[var(--radius)] relative',
  table: 'w-full border-collapse text-sm',
  table_compact: '[&_td]:py-[4px] [&_th]:py-[6px]',
  table_normal: '[&_td]:py-[9px] [&_th]:py-[9px]',
  table_comfortable: '[&_td]:py-[14px] [&_th]:py-[12px]',
  thCheck: 'p-[10px_12px] bg-[var(--color-surface)] border-b-2 border-[var(--color-border)] w-10 sticky top-0 z-[3]',
  th: 'relative text-left px-[14px] py-[10px] bg-[var(--color-surface)] border-b-2 border-[var(--color-border)] font-semibold whitespace-nowrap select-none sticky top-0 z-[2]',
  thInner: 'inline-flex items-center gap-1 pr-2',
  resizeHandle: 'absolute top-0 right-0 h-full w-2 cursor-col-resize bg-transparent border-0 p-0 hover:bg-[color-mix(in_srgb,var(--color-primary)_20%,transparent)]',
  sortArrow: 'text-[var(--color-primary)] ml-0.5',
  tr: 'border-b border-[var(--color-border)] transition-colors duration-100',
  trSelected: 'bg-[color-mix(in_srgb,var(--color-primary)_6%,transparent)]',
  tdCheck: 'p-[10px_12px]',
  td: 'px-[14px] py-[10px] align-middle',
  tdAction: 'p-[4px_8px] text-right',
  expandBtn: 'bg-transparent border-0 cursor-pointer text-[var(--color-muted)] text-[14px] leading-none',
  expandedRow: 'border-b border-[var(--color-border)] bg-[var(--color-surface)]',
  expandedCell: 'px-5 py-4',
  groupRow: 'bg-[var(--color-surface)] border-b border-[var(--color-border)]',
  groupCell: 'px-3 py-2 sticky top-[41px] z-[1] bg-[var(--color-surface)]',
  groupToggle: 'bg-transparent border-0 cursor-pointer font-semibold text-[13px] text-[var(--color-fg)]',
  groupCount: 'ml-2 rounded-full bg-[var(--color-bg)] border border-[var(--color-border)] px-2 py-0.5 text-[11px] text-[var(--color-muted)]',
  summaryRow: 'sticky bottom-0 z-[2] bg-[var(--color-surface)] border-t-2 border-[var(--color-border)] font-semibold',
  summaryCell: 'px-[14px] py-[9px] text-[13px] text-[var(--color-fg)]',

  emptyCell: 'p-0',
  errorCell: 'text-center p-4 text-[var(--color-danger)] text-[13px]',

  emptyState: 'flex flex-col items-center py-12 px-4 gap-3',
  emptyIcon: 'text-[36px] text-[var(--color-muted)] leading-none',
  emptyText: 'text-[var(--color-muted)] text-sm m-0',
  retryBtn: 'bg-[var(--color-surface)] border border-[var(--color-border)] rounded-[var(--radius)] px-[14px] py-[6px] text-[13px] cursor-pointer',
  retryInlineBtn: 'bg-transparent border-0 text-[var(--color-primary)] underline cursor-pointer text-[13px] px-1 py-0',
  ctaBtn: 'bg-[var(--color-primary)] text-[var(--color-primary-fg)] rounded-[var(--radius)] px-4 py-2 text-sm font-medium no-underline inline-block',

  contextMenu: 'fixed bg-[var(--color-bg)] border border-[var(--color-border)] rounded-[var(--radius)] shadow-[0_4px_16px_rgba(0,0,0,0.12)] z-[9998] min-w-[160px] flex flex-col overflow-hidden py-1',

  menuBtn: 'bg-transparent border border-transparent rounded-[var(--radius)] px-2 py-0.5 cursor-pointer text-[18px] leading-none text-[var(--color-muted)]',
  menu: 'absolute right-0 top-full mt-1 bg-[var(--color-bg)] border border-[var(--color-border)] rounded-[var(--radius)] shadow-[0_4px_12px_rgba(0,0,0,0.1)] z-20 min-w-[140px] flex flex-col overflow-hidden',
  menuItem: 'bg-transparent border-0 px-[14px] py-[9px] text-[13px] cursor-pointer text-left text-[var(--color-fg)]',
  menuItemDanger: 'bg-transparent border-0 px-[14px] py-[9px] text-[13px] cursor-pointer text-left text-[var(--color-danger)]',

  editInput: 'w-full border border-[var(--color-primary)] rounded-[var(--radius)] px-2 py-[3px] text-[13px] box-border',
  editSelect: 'w-full border border-[var(--color-primary)] rounded-[var(--radius)] px-1.5 py-[3px] text-[13px] bg-[var(--color-bg)]',
  editableCell: 'cursor-text block w-full min-h-[20px] border-0 border-b border-dashed border-[var(--color-border)] bg-transparent p-0 text-left text-inherit',

  footer: 'flex items-center gap-3 py-[8px] px-[2px] flex-wrap shrink-0 border-t border-[var(--color-border)]',
  footerCount: 'text-[13px] text-[var(--color-muted)]',
  footerLoading: 'text-[13px] text-[var(--color-muted)]',
  loadMore: 'bg-[var(--color-surface)] border border-[var(--color-border)] rounded-[var(--radius)] px-[14px] py-[5px] text-[13px] cursor-pointer',
  paginControls: 'flex items-center gap-0.5',
  paginBtn: 'inline-flex items-center justify-center w-7 h-7 border border-[var(--color-border)] rounded-[var(--radius)] bg-[var(--color-bg)] cursor-pointer text-[16px] text-[var(--color-muted)] disabled:opacity-40 disabled:cursor-not-allowed hover:bg-[var(--color-surface)]',
  paginInfo: 'px-2.5 text-[12px] text-[var(--color-muted)] min-w-[3.5rem] text-center tabular-nums',

  toastStack: 'fixed bottom-6 left-1/2 -translate-x-1/2 flex flex-col gap-2 z-[9999] pointer-events-none',
  toast: 'flex items-center gap-3 bg-[var(--color-fg)] text-[var(--color-bg)] rounded-[var(--radius)] px-4 py-[10px] shadow-[0_4px_16px_rgba(0,0,0,0.3)] min-w-[280px] pointer-events-auto',
  toastLabel: 'flex-1 text-[13px]',
  undoBtn: 'bg-white/20 border border-white/30 rounded-[var(--radius)] px-[10px] py-[3px] text-xs cursor-pointer text-inherit font-semibold',
  dismissBtn: 'bg-transparent border-0 cursor-pointer text-inherit text-base p-0 leading-none opacity-60',
  modalBackdrop: 'fixed inset-0 z-[9999] bg-black/40 flex items-center justify-center p-4 backdrop-blur-[2px]',
  modal: 'bg-[var(--color-bg)] border border-[var(--color-border)] rounded-[var(--radius)] shadow-[0_20px_60px_rgba(0,0,0,0.25)] p-4 flex flex-col gap-3 min-w-[320px]',
  modalActions: 'flex justify-end gap-2 pt-2',
};
