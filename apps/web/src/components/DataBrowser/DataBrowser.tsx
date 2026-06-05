'use client';

import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CardView } from './views/CardView';
import { KanbanView } from './views/KanbanView';
import { AiPanel, type AiFieldDescriptor } from './panels/AiPanel';
import { FilterBuilder } from './filters/FilterBuilder';
import { ActiveFilterChips } from './filters/ActiveFilterChips';
import { ColumnsPanel } from './panels/ColumnsPanel';
import { BulkEditDialog } from './panels/BulkEditDialog';
import { Toolbar } from './toolbar/Toolbar';
import { TableView } from './table/TableView';
import { ContextMenu } from './table/ContextMenu';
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
import { useSavedViews } from './hooks/useSavedViews';
import { useOnlineStatus } from './hooks/useOnlineStatus';
import { useSmartUndo } from './hooks/useSmartUndo';
import { useVirtualRows } from './hooks/useVirtualRows';
import { useDerivedRows } from './hooks/useDerivedRows';
import { useKeyboardShortcuts } from './hooks/useKeyboardShortcuts';
import { useDataBrowserState } from './hooks/useDataBrowserState';
import { usePinnedRows } from './hooks/usePinnedRows';
import { useStaleRefetch } from './hooks/useStaleRefetch';
import { useInfiniteScrollSentinel } from './hooks/useInfiniteScrollSentinel';
import { PinnedSection } from './views/PinnedSection';
import { rowsToTsv } from './hooks/clipboardTsv';
import { cl } from './styles';
import { Banner, EmptyState as EmptyStatePrimitive, ErrorBox, safeGet } from '@/components/databrowser-ui';
import { formatCount } from '@/lib/format/datetime';
import { useInfiniteQuery, useQueryClient, type InfiniteData } from '@tanstack/react-query';
import { createPortal } from 'react-dom';

// Reads the double-submit CSRF cookie for authenticated POSTs to AI endpoints.
function readCsrfToken(): string {
  if (typeof document === 'undefined') return '';
  for (const part of document.cookie.split(';')) {
    const [k, ...rest] = part.trim().split('=');
    if (k === 'zn45_csrf') return decodeURIComponent(rest.join('='));
  }
  return '';
}

// Client-side evaluation of per-column header filters (FN9). A value is either a
// single value (equality) or a `{ from, to }` range (numeric when both ends
// parse as numbers, else lexical — works for ISO dates).
function matchesColFilters(row: Row, colFilters: Record<string, unknown>): boolean {
  for (const [key, value] of Object.entries(colFilters)) {
    if (value == null || value === '') continue;
    const cell = row[key];
    if (typeof value === 'object') {
      const { from, to } = value as { from?: string; to?: string };
      const cs = cell == null ? '' : String(cell);
      const cn = Number(cs);
      const numeric =
        cs !== '' && Number.isFinite(cn) &&
        (!from || Number.isFinite(Number(from))) && (!to || Number.isFinite(Number(to)));
      if (numeric) {
        if (from && cn < Number(from)) return false;
        if (to && cn > Number(to)) return false;
      } else {
        if (from && cs < from) return false;
        if (to && cs > to) return false;
      }
    } else if (String(cell ?? '') !== String(value)) {
      return false;
    }
  }
  return true;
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
   * Override the generic `CardView` rendering when `viewMode === 'card'`.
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
  subtitle: _subtitle,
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

  const s = useDataBrowserState<R>({ initialColumns, defaultRowDensity, pageSizes, viewModes, groupBy });
  const {
    columns, setColumns,
    sort, setSort,
    filters, setFilters,
    filterGroups, setFilterGroups,
    search, setSearch,
    debouncedSearch, setDebouncedSearch,
    selected, setSelected,
    pageSize,
    openMenu, setOpenMenu,
    contextMenu, setContextMenu,
    showViewsPanel, setShowViewsPanel,
    showColumnPanel, setShowColumnPanel,
    showFilterBuilder, setShowFilterBuilder,
    viewName, setViewName,
    viewMode, setViewMode,
    editingCell, setEditingCell,
    editValue, setEditValue,
    isMobile, setIsMobile,
    isRtl, setIsRtl,
    showSettings, setShowSettings,
    scrollMode, setScrollMode,
    currentPage, setCurrentPage,
    internalDensity, setInternalDensity,
    expandedRows, setExpandedRows,
    activeGroupBy, setActiveGroupBy,
    collapsedGroups, setCollapsedGroups,
    showBulkEdit, setShowBulkEdit,
    bulkEditField, setBulkEditField,
    bulkEditValue, setBulkEditValue,
    showFooter, setShowFooter,
    showOverflow, setShowOverflow,
    showExport, setShowExport,
    showGroupByMenu, setShowGroupByMenu,
    autoRefresh, setAutoRefresh,
    theme, setTheme,
    summaryRowVisible, setSummaryRowVisible,
    showAi, setShowAi,
    menuRef, contextMenuRef, searchDebounceRef,
  } = s;

  const density = rowDensity ?? internalDensity;
  const effectiveGroupBy = enableGrouping ? activeGroupBy : '';

  const { views, saveView, deleteView } = useSavedViews(moduleId);
  const pins = usePinnedRows(moduleId);
  // Per-column header filters (FN9) — applied client-side over the derived rows.
  const [colFilters, setColFilters] = useState<Record<string, unknown>>({});
  const onColFilter = useCallback((key: string, value: unknown) => {
    setColFilters((prev) => {
      const next = { ...prev };
      if (value == null || value === '') delete next[key];
      else next[key] = value;
      return next;
    });
  }, []);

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
    let parsedSort: { field: string; dir: 'asc' | 'desc' } | undefined;
    if (sortParam) {
      const [field, dir] = sortParam.split(':');
      if (field) parsedSort = { field, dir: (dir ?? 'asc') as 'asc' | 'desc' };
    }
    const parsedFilters: Record<string, unknown> = {};
    p.forEach((val, key) => {
      if (!key.startsWith('_')) parsedFilters[key] = val;
    });
    return { sort: parsedSort, search: searchParam, filters: parsedFilters };
  }

  // ── Apply URL-derived state after mount ──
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
  }, [search, searchDebounceRef, setDebouncedSearch]);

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
  }, [setIsMobile]);

  // ── RTL ──
  useEffect(() => {
    const check = () => setIsRtl(document.documentElement.dir === 'rtl');
    check();
    const obs = new MutationObserver(check);
    obs.observe(document.documentElement, { attributes: true, attributeFilter: ['dir'] });
    return () => obs.disconnect();
  }, [setIsRtl]);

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

  // ── Stale-data bar (FN3) — true when a background refetch runs > 500ms ──
  const isStale = useStaleRefetch([moduleId, 'list']);

  // ── Infinite-scroll sentinel (IS1/IS5) — replaces the "Load more" button ──
  const { sentinelRef } = useInfiniteScrollSentinel({
    hasMore: scrollMode === 'infinite' && !!dataQuery.hasNextPage,
    isFetching: dataQuery.isFetchingNextPage,
    onLoadMore: () => void dataQuery.fetchNextPage(),
  });

  // ── Auto-refresh (AR1/AR2: off / 1m / 5m / 15m) ──
  useEffect(() => {
    const intervalMs: Record<string, number> = { '1m': 60_000, '5m': 300_000, '15m': 900_000 };
    const ms = intervalMs[autoRefresh];
    if (!ms) return;
    const id = setInterval(refreshList, ms);
    return () => clearInterval(id);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoRefresh]);

  // Reset row selection whenever the result set changes (sort/filter/search).
  useEffect(() => {
    setSelected(new Set());
    setCurrentPage(0);
  }, [dataQueryKey, setSelected, setCurrentPage]);

  // Reset page when scroll mode changes.
  useEffect(() => {
    setCurrentPage(0);
  }, [scrollMode, setCurrentPage]);

  useEffect(() => {
    if (groupBy !== undefined) setActiveGroupBy(groupBy);
  }, [groupBy, setActiveGroupBy]);

  // ── Sort ──
  const toggleSort = useCallback((field: string) => {
    setSort((prev) => {
      if (prev?.field === field) return { field, dir: prev.dir === 'asc' ? 'desc' : 'asc' };
      return { field, dir: 'asc' };
    });
  }, [setSort]);

  // ── Selection ──
  const toggleRow = useCallback((id: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, [setSelected]);

  function toggleAll() {
    const allIds = displayedRows.map((r) => String(r[rowKey]));
    if (selected.size === allIds.length) {
      setSelected(new Set());
    } else {
      setSelected(new Set(allIds));
    }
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

  const startColumnResize = useCallback((e: React.MouseEvent, key: string) => {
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
  }, [columns, setColumns]);

  // ── Inline editing ──
  const startEdit = useCallback((rowId: string, field: string, currentValue: unknown) => {
    setEditingCell({ rowId, field });
    setEditValue(currentValue === null || currentValue === undefined ? '' : String(currentValue));
  }, [setEditingCell, setEditValue]);

  const commitEdit = useCallback(async (rowId: string, field: string) => {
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
  }, [onUpdate, rows, rowKey, queryClient, dataQueryKey, editValue, refreshList, undoStore, setEditingCell]);

  async function applyBulkEdit() {
    if (!onUpdate || !bulkEditField || selected.size === 0) return;
    await Promise.all([...selected].map((id) => onUpdate(id, { [bulkEditField]: bulkEditValue } as Partial<R>)));
    setShowBulkEdit(false);
    setBulkEditField('');
    setBulkEditValue('');
    setSelected(new Set());
    refreshList();
  }

  // ── AI-assisted FilterBuilder ("Suggest with AI") ──
  // Only wired when the opt-in `ai` prop is set (beneficiary scope). Asks the
  // filter-extend endpoint for complementary conditions and appends them.
  const [suggestingFilters, setSuggestingFilters] = useState(false);
  const handleSuggestFilters = useCallback(async () => {
    if (!ai) return;
    setSuggestingFilters(true);
    try {
      const res = await fetch('/api/ai/databrowser/filter-extend', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': readCsrfToken() },
        body: JSON.stringify({
          module: ai.module,
          allowedFields: ai.fields,
          currentGroups: filterGroups.map((g) => ({
            operator: g.operator,
            conditions: g.conditions.map((c) => ({ field: c.field, op: c.op, value: c.value })),
          })),
        }),
      });
      if (!res.ok) return;
      const data = (await res.json()) as {
        filterGroups?: Array<{ operator: 'AND' | 'OR'; conditions: Array<{ field: string; op: string; value: string }> }>;
      };
      const stamp = Date.now();
      const suggested = (data.filterGroups ?? [])
        .filter((g) => g.conditions.length > 0)
        .map((g, gi) => ({
          id: `ai-${stamp}-${gi}`,
          operator: g.operator,
          conditions: g.conditions.map((c, ci) => ({
            id: `ai-${stamp}-${gi}-${ci}`,
            field: c.field,
            op: c.op as FilterGroup['conditions'][number]['op'],
            value: c.value,
          })),
        }));
      if (suggested.length > 0) setFilterGroups((prev) => [...prev, ...suggested]);
    } finally {
      setSuggestingFilters(false);
    }
  }, [ai, filterGroups, setFilterGroups]);

  const copyRowsToClipboard = useCallback(() => {
    const selectedRows = displayedRows.filter((row) => selected.has(String(row[rowKey])));
    const rowsToCopy = selectedRows.length > 0 ? selectedRows : displayedRows;
    void navigator.clipboard?.writeText(rowsToTsv(rowsToCopy, visibleCols));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selected, rowKey]);

  // ── Derived state ──
  const pageRows = scrollMode === 'paginate'
    ? (dataQuery.data?.pages[currentPage]?.rows ?? [])
    : rows;
  const derivedRows = useDerivedRows(pageRows, filterGroups);
  // Apply per-column header filters (FN9), then split pinned rows (FN2) out of
  // the main list — pinned rows render in their own section above the views.
  const colFilteredRows = useMemo(
    () => (Object.keys(colFilters).length === 0 ? derivedRows : derivedRows.filter((r) => matchesColFilters(r, colFilters))),
    [derivedRows, colFilters],
  );
  const pinnedSet = useMemo(() => new Set(pins.pinnedIds), [pins.pinnedIds]);
  const pinnedDisplayRows = useMemo(
    () =>
      pins.pinnedIds
        .map((id) => colFilteredRows.find((r) => String(r[rowKey]) === id))
        .filter((r): r is R => r !== undefined),
    [pins.pinnedIds, colFilteredRows, rowKey],
  );
  const displayedRows = useMemo(
    () => (pinnedSet.size === 0 ? colFilteredRows : colFilteredRows.filter((r) => !pinnedSet.has(String(r[rowKey])))),
    [colFilteredRows, pinnedSet, rowKey],
  );

  // ── Keyboard shortcuts: ⌘K (AI) · Escape (close overlays) · ⌘C (copy TSV) ──
  useKeyboardShortcuts({
    onToggleAi: () => setShowAi((v) => !v),
    onCloseOverlays: () => {
      setOpenMenu(null);
      setContextMenu(null);
      setShowColumnPanel(false);
      setShowFilterBuilder(false);
      setShowViewsPanel(false);
      setShowSettings(false);
      setShowOverflow(false);
      setShowAi(false);
      setShowBulkEdit(false);
    },
    onCopySelected: copyRowsToClipboard,
    hasSelection: selected.size > 0,
  });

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

  const selectedRows = useMemo(
    () => displayedRows.filter((r) => selected.has(String(r[rowKey]))),
    [displayedRows, selected, rowKey],
  );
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
  // Doubles as the error state: when the query failed we surface the gallium
  // `ErrorBox` with a Retry; otherwise the `EmptyState` primitive (with an
  // optional CTA link rendered as the action button).
  const EmptyState = error ? (
    <ErrorBox
      title={t('errorLoad')}
      message={error}
      retryLabel={t('retry')}
      onRetry={() => void dataQuery.refetch()}
    />
  ) : emptyStateCta ? (
    <EmptyStatePrimitive
      icon="inbox"
      title={t('noResults')}
      cta={{
        label: emptyStateCta.label,
        onClick: () => router.push(emptyStateCta.href),
      }}
    />
  ) : (
    <EmptyStatePrimitive icon="inbox" title={t('noResults')} />
  );

  return (
    <div className={cl.root} style={{ direction: isRtl ? 'rtl' : 'ltr' }}>
      {/* ── Offline banner ── */}
      {!isOnline && (
        <div className={cl.offlineBanner} role="status">
          <Banner icon="alertTriangle" title={t('offline')} />
        </div>
      )}

      {/* ── Error banner ── */}
      {error && (
        <div role="alert" className={cl.errorBanner}>
          <ErrorBox
            title={t('errorLoad')}
            message={error}
            retryLabel={t('retry')}
            onRetry={() => void dataQuery.refetch()}
          />
        </div>
      )}

      {(title || onNew) && (
        <div className={cl.header}>
          <div>
            <h2 className={cl.title}>{title}</h2>
            <p className="g-countline">
              <span>
                <b>{displayedRows.length}</b> {t('header.shown')}
              </span>
              {total ? (
                <span>
                  · <b>{total.toLocaleString()}</b> {t('header.total')}
                </span>
              ) : null}
              {filterCount > 0 ? (
                <span>
                  · <b>{filterCount}</b>{' '}
                  {filterCount > 1 ? t('header.filtersActive_plural') : t('header.filtersActive')}
                </span>
              ) : null}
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
        <AiPanel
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
          onClose={() => setShowAi(false)}
        />
      )}

      {/* ── Toolbar ── */}
      <Toolbar
        isMobile={isMobile}
        search={search}
        setSearch={setSearch}
        filterCount={filterCount}
        onOpenFilterBuilder={() => setShowFilterBuilder(true)}
        onOpenColumnPanel={() => setShowColumnPanel(true)}
        quickFilterPresets={quickFilterPresets}
        onApplyQuickFilter={(preset) => { setFilters(preset.filters ?? {}); setFilterGroups(preset.filterGroups ?? []); }}
        viewMode={viewMode}
        setViewMode={setViewMode}
        viewModes={viewModes}
        kanbanGroupBy={kanbanGroupBy}
        density={density}
        setInternalDensity={setInternalDensity}
        refreshList={refreshList}
        showSettings={showSettings}
        setShowSettings={setShowSettings}
        scrollMode={scrollMode}
        setScrollMode={setScrollMode}
        summaryRow={summaryRow}
        summaryRowVisible={summaryRowVisible}
        setSummaryRowVisible={setSummaryRowVisible}
        showFooter={showFooter}
        setShowFooter={setShowFooter}
        autoRefresh={autoRefresh}
        setAutoRefresh={setAutoRefresh}
        enableGrouping={enableGrouping}
        groupByOptions={groupByOptions}
        activeGroupBy={activeGroupBy}
        setActiveGroupBy={setActiveGroupBy}
        setCollapsedGroups={setCollapsedGroups}
        showGroupByMenu={showGroupByMenu}
        setShowGroupByMenu={setShowGroupByMenu}
        views={views}
        viewName={viewName}
        setViewName={setViewName}
        onSaveView={handleSaveView}
        onApplyView={applyView}
        onDeleteView={deleteView}
        showViewsPanel={showViewsPanel}
        setShowViewsPanel={setShowViewsPanel}
        exportFilename={exportFilename}
        columns={columns as ColumnDef[]}
        displayedRows={displayedRows}
        selectedRows={selectedRows}
        enablePdfExport={enablePdfExport}
        showExport={showExport}
        setShowExport={setShowExport}
        onCopyTsv={copyRowsToClipboard}
        hasAi={!!ai}
        showAi={showAi}
        setShowAi={setShowAi}
        theme={theme}
        setTheme={setTheme}
        showOverflow={showOverflow}
        setShowOverflow={setShowOverflow}
        onOpenColumnPanelMobile={() => setShowColumnPanel(true)}
        onShowAiMobile={() => setShowAi(true)}
      />

      {subToolbar}

      {filterGroups.some((g) => g.conditions.length > 0) && (
        <ActiveFilterChips
          filterGroups={filterGroups}
          columns={columns}
          onRemoveGroup={(id) => setFilterGroups((p) => p.filter((g) => g.id !== id))}
          onEdit={() => setShowFilterBuilder(true)}
          onClearAll={() => setFilterGroups([])}
        />
      )}
      {/* ── Bulk action bar ── */}
      {selected.size > 0 && (bulkActions || (enableBulkEdit && editableColumns.length > 0)) && (
        <div className={cl.bulkBar}>
          <span className={cl.bulkCount}>{t('bulk.selected', { count: selected.size })}</span>
          <span className="grow" />
          {(bulkActions ?? []).map((a) => (
            <button
              key={a.label}
              type="button"
              onClick={() => void Promise.resolve(a.onClick([...selected])).then(() => { refreshList(); setSelected(new Set()); })}
              className={a.danger ? cl.bulkBtnDanger : undefined}
            >
              {a.label}
            </button>
          ))}
          {enableBulkEdit && editableColumns.length > 0 && (
            <button type="button" onClick={() => { setBulkEditField(editableColumns[0]?.key ?? ''); setShowBulkEdit(true); }}>
              <span className="pi pi-pencil" style={{ fontSize: 11, marginInlineEnd: 4 }} />
              {t('bulk.edit')}
            </button>
          )}
          <button type="button" className={cl.bulkClear} onClick={() => setSelected(new Set())} title={t('bulk.clear')}>
            {t('bulk.clear')}
          </button>
        </div>
      )}

      {/* ── Pinned rows (FN2) — above the main list, not in kanban ── */}
      {effectiveViewMode !== 'kanban' && (
        <PinnedSection
          pinnedRows={pinnedDisplayRows}
          columns={visibleCols as ColumnDef[]}
          rowKey={rowKey as keyof Row}
          renderCell={(row, col) => (col.render ? col.render(row[col.key], row) : safeGet(row, col.key))}
          onUnpin={pins.unpin}
          onMoveUp={(id) => pins.move(id, -1)}
          onMoveDown={(id) => pins.move(id, 1)}
          onRowClick={onRowClick as ((row: Row) => void) | undefined}
        />
      )}

      {/* ── View renderers ── */}
      {effectiveViewMode === 'kanban' && kanbanGroupBy ? (
        <KanbanView
          rows={displayedRows}
          columns={visibleCols}
          rowKey={rowKey}
          groupBy={kanbanGroupBy}
          rowActions={rowActions}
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
          <CardView
            rows={displayedRows}
            columns={visibleCols}
            rowKey={rowKey}
            selected={selected}
            onSelect={toggleRow}
            onRowClick={onRowClick}
            rowActions={rowActions}
            emptyNode={isEmpty ? EmptyState : undefined}
            infiniteSentinelRef={scrollMode === 'infinite' ? sentinelRef : undefined}
          />
        )
      ) : (
        <TableView
          title={title}
          moduleId={moduleId}
          density={density}
          rowKey={rowKey}
          pinnedCols={pinnedCols}
          unpinnedCols={unpinnedCols}
          visibleCols={visibleCols}
          colSpan={colSpan}
          displayedRows={displayedRows}
          tableItems={tableItems}
          virtualRows={virtualRows}
          sort={sort}
          toggleSort={toggleSort}
          selected={selected}
          allSelected={allSelected}
          toggleRow={toggleRow}
          toggleAll={toggleAll}
          hasCheckboxCol={hasCheckboxCol}
          hasExpandableRows={hasExpandableRows}
          rowActions={rowActions}
          highlightRules={highlightRules}
          loading={loading}
          isEmpty={isEmpty}
          error={error}
          loadingMore={scrollMode === 'infinite' && dataQuery.isFetchingNextPage}
          hasMore={scrollMode === 'infinite' && !!dataQuery.hasNextPage && effectiveViewMode !== 'kanban'}
          onLoadMore={() => void dataQuery.fetchNextPage()}
          infiniteSentinelRef={scrollMode === 'infinite' && effectiveViewMode !== 'kanban' ? sentinelRef : undefined}
          pinnedIds={pinnedSet}
          onTogglePin={(id) => (pins.isPinned(id) ? pins.unpin(id) : pins.pin(id))}
          colFilters={colFilters}
          onColFilter={onColFilter}
          isStale={isStale}
          enableVirtual={enableVirtual}
          containerRef={containerRef}
          paddingTop={paddingTop}
          paddingBottom={paddingBottom}
          rowHeight={rowHeight}
          collapsedGroups={collapsedGroups}
          setCollapsedGroups={setCollapsedGroups}
          expandedRows={expandedRows}
          setExpandedRows={setExpandedRows}
          renderExpandedRow={renderExpandedRow}
          summaryRow={summaryRow}
          summaryRowVisible={summaryRowVisible}
          summaryCells={summaryCells}
          editingCell={editingCell}
          editValue={editValue}
          setEditValue={setEditValue}
          startEdit={startEdit}
          commitEdit={commitEdit}
          cancelEdit={() => setEditingCell(null)}
          hasOnUpdate={!!onUpdate}
          onRowClick={onRowClick}
          startColumnResize={startColumnResize}
          setContextMenu={setContextMenu}
          setOpenMenu={setOpenMenu}
          emptyState={EmptyState}
          onRetry={() => void dataQuery.refetch()}
        />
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
        ) : null}

        {loading && rows.length === 0 && (
          <span className={cl.footerLoading}>{t('loadingEllipsis')}</span>
        )}
      </div>
      )}

      {/* ── Row actions menus (dot menu + right-click context menu) ── */}
      <ContextMenu
        rowActions={rowActions}
        openMenu={openMenu}
        setOpenMenu={setOpenMenu}
        contextMenu={contextMenu}
        setContextMenu={setContextMenu}
        displayedRows={displayedRows}
        virtualRows={virtualRows}
        rowKey={rowKey}
        menuRef={menuRef}
        contextMenuRef={contextMenuRef}
        refreshList={refreshList}
        onShowAi={() => setShowAi(true)}
      />

      {/* ── FilterBuilder modal portal ── */}
      {showFilterBuilder && typeof document !== 'undefined' && createPortal(
        <div className={cl.modalBackdrop} role="presentation" onClick={() => setShowFilterBuilder(false)}>
          <div className={cl.modal} role="dialog" aria-modal="true" aria-label={t('filterBtn')} onClick={(e) => e.stopPropagation()} style={{ maxWidth: 560 }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
              <div className={cl.panelTitle} style={{ margin: 0 }}>{t('filterBtn')}</div>
              <button type="button" onClick={() => setShowFilterBuilder(false)} style={{ background: 'none', border: 'none', cursor: 'pointer', fontSize: 18, color: 'var(--g-muted)', lineHeight: 1 }}>×</button>
            </div>
            <FilterBuilder
              columns={columns.some((c) => c.filterable) ? columns.filter((c) => c.filterable) : columns}
              groups={filterGroups}
              onChange={setFilterGroups}
              onSuggest={ai ? handleSuggestFilters : undefined}
              suggesting={suggestingFilters}
            />
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 16 }}>
              <button
                type="button"
                onClick={() => setFilterGroups([])}
                className={cl.clearFilters}
                disabled={filterGroups.length === 0}
                style={filterGroups.length === 0 ? { opacity: 0.4, cursor: 'not-allowed' } : undefined}
              >
                {t('clearAll')}
              </button>
              <div style={{ flex: 1 }} />
              <button type="button" onClick={() => setShowFilterBuilder(false)} className="g-btn g-btn-secondary">{t('filterCancel')}</button>
              <button type="button" onClick={() => setShowFilterBuilder(false)} className={cl.primaryBtn}>{t('filterApply')}</button>
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* ── ColumnPanel modal portal ── */}
      {showColumnPanel && (
        <ColumnsPanel
          columns={columns}
          onClose={() => setShowColumnPanel(false)}
          onToggleVisibility={toggleColumnVisibility}
          onMoveColumn={moveColumn}
          onTogglePin={toggleColumnPin}
          onResetDefaults={() => setColumns(initialColumns)}
        />
      )}

      {showBulkEdit && (
        <BulkEditDialog
          editableColumns={editableColumns}
          bulkEditField={bulkEditField}
          setBulkEditField={setBulkEditField}
          bulkEditValue={bulkEditValue}
          setBulkEditValue={setBulkEditValue}
          selectedCount={selected.size}
          onClose={() => setShowBulkEdit(false)}
          onApply={() => void applyBulkEdit()}
        />
      )}

      {/* ── Undo toasts ── */}
      <UndoToasts />
    </div>
  );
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
