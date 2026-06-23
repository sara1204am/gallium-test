'use client';

import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CardView } from './views/CardView';
import { KanbanView } from './views/KanbanView';
import { BackToTop, useScrollBackTop } from './views/scrollBackTop';
import { Icon } from '../alerts/Icon';
import { FilterBuilder } from './filters/FilterBuilder';
import { ActiveFilterChips } from './filters/ActiveFilterChips';
import { ColumnsPanel } from './panels/ColumnsPanel';
import { BulkEditDialog } from './panels/BulkEditDialog';
import { Toolbar } from './toolbar/Toolbar';
import { TableView } from './table/TableView';
import { DataTablePrimeView } from './table/DataTablePrimeView';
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
import { useLanes } from './hooks/useLanes';
import { useConnectivity } from '@/hooks/useConnectivity';
import { useSmartUndo } from './hooks/useSmartUndo';
import { useVirtualRows } from './hooks/useVirtualRows';
import { useDerivedRows } from './hooks/useDerivedRows';
import { useKeyboardShortcuts } from './hooks/useKeyboardShortcuts';
import { useDataBrowserState } from './hooks/useDataBrowserState';
import { useStaleRefetch } from './hooks/useStaleRefetch';
import { useBrowserPersistence, type BrowserPrefs } from './hooks/useBrowserPersistence';
import { useInfiniteScrollSentinel } from './hooks/useInfiniteScrollSentinel';
import { rowsToTsv } from './hooks/clipboardTsv';
import { encodeFilterGroups } from './createFetchData';
import { cl } from './styles';
import { Banner, ConfirmDialog, EmptyState as EmptyStatePrimitive, ErrorBox, Modal } from '@/components/databrowser-ui';
import { useToast } from '@/context/ToastContext';
import { useUxSettings } from '@/context/UxSettingsContext';
import { formatCount } from '@/lib/format/datetime';
import { useInfiniteQuery, useIsFetching, useQueryClient, type InfiniteData } from '@tanstack/react-query';
import { Paginator, type PaginatorPageChangeEvent } from 'primereact/paginator';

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

// Drop incomplete (empty-value) conditions and any resulting empty groups —
// used when the FilterBuilder draft is committed on "Apply".
function sanitizeFilterGroups(groups: FilterGroup[]): FilterGroup[] {
  return groups
    .map((g) => ({ ...g, conditions: g.conditions.filter((c) => c.value.trim() !== '') }))
    .filter((g) => g.conditions.length > 0);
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
  /** Use PrimeReact DataTable instead of the custom table view. */
  usePrimeDataTable?: boolean;
  /**
   * Slim, read-only-friendly mode: forces paginated scrolling (avoids the
   * infinite-scroll skeleton that can squeeze the flex table to 0 height) and
   * hides the non-essential toolbar controls (columns, saved views, density,
   * view-mode and the settings menu), keeping just search + filters + export +
   * refresh. Used by the /admin/logs tables.
   */
  minimal?: boolean;
  /**
   * The consumer's `fetchData` translates `filterGroups` server-side. When true,
   * the client-side `useDerivedRows`/per-column filtering is bypassed so rows are
   * not double-filtered (the server already returned the matching set).
   */
  serverFilter?: boolean;
  /**
   * Endpoint for full-dataset server-side export (e.g. `/api/beneficiaries/export`).
   * When set, the export menu offers "Export all" (CSV/XLSX) honoring the active
   * sort/search/filters + visible columns over the entire result set.
   */
  serverExportEndpoint?: string;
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
  pageSizes: pageSizesProp,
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
  usePrimeDataTable = true,
  serverFilter = false,
  serverExportEndpoint,
  minimal = false,
}: Props<R>) {
  const t = useTranslations('dataBrowser');
  const router = useRouter();
  const { isOnline } = useConnectivity();
  const undoStore = useSmartUndo();
  const toast = useToast();
  // Page-size options: a caller-provided list wins (component value prevails);
  // otherwise the app default (`page_size_default` first → initial rows) unioned
  // with the standard sizes + `page_size_max`. Default reproduces current sizes.
  const ux = useUxSettings();
  const pageSizes = pageSizesProp ?? Array.from(new Set([ux.pageSizeDefault, ...DEFAULT_PAGE_SIZES, ux.pageSizeMax]));
  // Bulk action awaiting confirmation (set when an action carries `confirm`).
  const [pendingBulk, setPendingBulk] = useState<{ action: BulkAction; ids: string[] } | null>(null);
  // Scroll + back-to-top for the card view (the table/kanban manage their own).
  const cardScroll = useScrollBackTop(320);

  const s = useDataBrowserState<R>({ initialColumns, defaultRowDensity, pageSizes, viewModes, groupBy });
  const {
    columns, setColumns,
    sort, setSort,
    filters, setFilters,
    filterGroups, setFilterGroups,
    draftFilterGroups, setDraftFilterGroups,
    search, setSearch,
    debouncedSearch, setDebouncedSearch,
    selected, setSelected,
    pageSize, setPageSize,
    openMenu, setOpenMenu,
    contextMenu, setContextMenu,
    showViewsPanel, setShowViewsPanel,
    showColumnPanel, setShowColumnPanel,
    showFilterBuilder, setShowFilterBuilder,
    viewName, setViewName,
    viewMode, setViewMode,
    isMobile, setIsMobile,
    isRtl, setIsRtl,
    showSettings, setShowSettings,
    scrollMode: scrollModeRaw, setScrollMode,
    currentPage, setCurrentPage,
    internalDensity, setInternalDensity,
    expandedRows, setExpandedRows,
    activeGroupBy, setActiveGroupBy,
    collapsedGroups, setCollapsedGroups,
    showBulkEdit, setShowBulkEdit,
    bulkEditField, setBulkEditField,
    bulkEditValue, setBulkEditValue,
    showOverflow, setShowOverflow,
    showExport, setShowExport,
    showGroupByMenu, setShowGroupByMenu,
    autoRefresh, setAutoRefresh,
    summaryRowVisible, setSummaryRowVisible,
    selectionMode, setSelectionMode,
    columnFiltersEnabled, setColumnFiltersEnabled,
    menuRef, contextMenuRef, searchDebounceRef,
  } = s;

  const density = rowDensity ?? internalDensity;
  const effectiveGroupBy = enableGrouping ? activeGroupBy : '';
  // In minimal mode the scroll mode is pinned to pagination (a persisted
  // 'infinite' preference must not bring back the squeezing skeleton bug).
  const scrollMode = minimal ? 'paginate' : scrollModeRaw;

  const { views, saveView, deleteView } = useSavedViews(moduleId);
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

  // FilterBuilder edits a draft; nothing filters until "Apply" commits the
  // sanitized draft (empty conditions/groups dropped). The draft is re-seeded
  // from the applied groups each time the modal opens.
  const applyFilterDraft = useCallback(() => {
    setFilterGroups(sanitizeFilterGroups(draftFilterGroups));
    setShowFilterBuilder(false);
  }, [draftFilterGroups, setFilterGroups, setShowFilterBuilder]);
  useEffect(() => {
    if (showFilterBuilder) setDraftFilterGroups(filterGroups);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showFilterBuilder]);

  // ── Config persistence (B10) — snapshot of layout/filters/options, restored
  //    on mount. Default ON; toggled from the settings menu. With `syncUrl`,
  //    the URL still wins for sort/search (applied by the effect above).
  const prefsSnapshot: BrowserPrefs = useMemo(
    () => ({
      columns: columns.map((c) => ({ key: c.key, hidden: c.hidden, pinned: c.pinned ?? false, width: c.width })),
      sort,
      filterGroups,
      colFilters,
      scrollMode,
      density: internalDensity,
      pageSize,
      summaryRowVisible,
      selectionMode,
      autoRefresh,
      columnFiltersEnabled,
    }),
    [columns, sort, filterGroups, colFilters, scrollMode, internalDensity, pageSize, summaryRowVisible, selectionMode, autoRefresh, columnFiltersEnabled],
  );
  const restorePrefs = useCallback(
    (prefs: BrowserPrefs) => {
      if (prefs.columns) {
        const persistedColumns = prefs.columns;
        setColumns((prev) => {
          const byKey = new Map(prev.map((c) => [c.key, c]));
          const seen = new Set(persistedColumns.map((p) => p.key));
          const ordered: typeof prev = [];
          for (const pc of persistedColumns) {
            const col = byKey.get(pc.key);
            if (col) {
              ordered.push({ ...col, hidden: pc.hidden, pinned: (pc.pinned ?? false) as 'left' | false, width: pc.width ?? col.width });
            }
          }
          // Keep columns added since the snapshot was saved (appended, visible).
          for (const c of prev) if (!seen.has(c.key)) ordered.push(c);
          return ordered;
        });
      }
      if (!syncUrl && prefs.sort !== undefined) setSort(prefs.sort);
      if (prefs.filterGroups) setFilterGroups(prefs.filterGroups);
      if (prefs.colFilters) setColFilters(prefs.colFilters);
      if (prefs.scrollMode) setScrollMode(prefs.scrollMode);
      if (prefs.density) setInternalDensity(prefs.density);
      if (prefs.pageSize) setPageSize(prefs.pageSize);
      if (typeof prefs.summaryRowVisible === 'boolean') setSummaryRowVisible(prefs.summaryRowVisible);
      if (typeof prefs.selectionMode === 'boolean') setSelectionMode(prefs.selectionMode);
      if (prefs.autoRefresh) setAutoRefresh(prefs.autoRefresh);
      if (typeof prefs.columnFiltersEnabled === 'boolean') setColumnFiltersEnabled(prefs.columnFiltersEnabled);
    },
    [syncUrl, setColumns, setSort, setFilterGroups, setScrollMode, setInternalDensity, setPageSize, setSummaryRowVisible, setSelectionMode, setAutoRefresh, setColumnFiltersEnabled],
  );
  const persistence = useBrowserPersistence({ moduleId, snapshot: prefsSnapshot, restore: restorePrefs });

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

  // ── Data loading (TanStack Query) ──
  const queryClient = useQueryClient();
  // Filter groups + per-column filters only enter the query key (→ trigger
  // refetch) when the consumer resolves them server-side; client-side consumers
  // post-filter via useDerivedRows / matchesColFilters.
  const serverFilterGroups = serverFilter ? filterGroups : undefined;
  const serverColFilters = serverFilter && columnFiltersEnabled ? colFilters : undefined;
  const dataQueryKey = useMemo(
    () => [moduleId, 'list', { sort, filters, search: debouncedSearch, pageSize, filterGroups: serverFilterGroups, colFilters: serverColFilters }] as const,
    [moduleId, sort, filters, debouncedSearch, pageSize, serverFilterGroups, serverColFilters],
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
        filterGroups: serverFilterGroups,
        colFilters: serverColFilters,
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

  // Run a bulk action then refresh the list and clear the selection.
  const runBulkAction = useCallback(
    (action: BulkAction, ids: string[]) => {
      void Promise.resolve(action.onClick(ids)).then(() => {
        refreshList();
        setSelected(new Set());
      });
    },
    [refreshList, setSelected],
  );

  // ── Stale-data bar (FN3) — true when a background refetch runs > 500ms ──
  const isStale = useStaleRefetch([moduleId, 'list']);
  // ── Refresh feedback — true while ANY list fetch is in flight (manual
  //    refresh, auto-refresh, or page/filter change). Drives the spinning icon.
  const isRefreshing = useIsFetching({ queryKey: [moduleId, 'list'] }) > 0;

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

  // Leaving selection mode clears any active selection (and hides the bulk bar).
  useEffect(() => {
    if (!selectionMode) setSelected(new Set());
  }, [selectionMode, setSelected]);

  useEffect(() => {
    if (groupBy !== undefined) setActiveGroupBy(groupBy);
  }, [groupBy, setActiveGroupBy]);

  // ── Sort ──
  const toggleSort = useCallback((field: string) => {
    setSort((prev) => {
      // Cycle asc → desc → unsorted (3rd click clears, restoring the backend default).
      if (prev?.field !== field) return { field, dir: 'asc' };
      if (prev.dir === 'asc') return { field, dir: 'desc' };
      return undefined;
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
    // Saved snapshots are `{ simple, groups, colFilters }`; a legacy flat object
    // (no nested keys) is treated as the simple filters for backward-compat.
    const f = (view.filters ?? {}) as Record<string, unknown>;
    const nested = 'simple' in f || 'groups' in f || 'colFilters' in f;
    setFilters((nested ? (f.simple as Record<string, unknown>) : f) ?? {});
    setFilterGroups(nested ? ((f.groups as FilterGroup[]) ?? []) : []);
    setColFilters(nested ? ((f.colFilters as Record<string, unknown>) ?? {}) : {});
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
      // Capture the full filter state so applying the view restores everything.
      filters: { simple: filters, groups: filterGroups, colFilters },
      sort,
      hiddenColumns: columns.filter((c) => c.hidden).map((c) => c.key),
    });
    setViewName('');
    setShowViewsPanel(false);
  }

  // ── Column controls ── apply the Columns panel's order/visibility/pin choices.
  function applyColumnsPanel(orderedKeys: string[], hiddenKeys: string[], pinnedKeys: string[]) {
    const hiddenSet = new Set(hiddenKeys);
    const pinnedSet = new Set(pinnedKeys);
    setColumns((prev) => {
      const byKey = new Map(prev.map((c) => [c.key, c]));
      return orderedKeys
        .map((k) => byKey.get(k))
        .filter((c): c is (typeof prev)[number] => c !== undefined)
        .map((c) => ({
          ...c,
          hidden: hiddenSet.has(c.key),
          pinned: (pinnedSet.has(c.key) ? 'left' : false) as 'left' | false,
        }));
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
  // The editor lives inside CellContent (local state); here we only persist the
  // committed value with an optimistic cache patch + rollback on error.
  const commitEdit = useCallback(async (rowId: string, field: string, value: string) => {
    if (!onUpdate) return;
    const prevRow = rows.find((r) => String(r[rowKey]) === rowId);
    const prevValue = prevRow?.[field];
    // Optimistic cache update — patch the row in every loaded page.
    const patchRow = (next: unknown) => {
      queryClient.setQueryData<InfiniteData<DataPage<R>, string | undefined>>(
        dataQueryKey,
        (old) =>
          old
            ? {
                ...old,
                pages: old.pages.map((pg) => ({
                  ...pg,
                  rows: pg.rows.map((r) =>
                    String(r[rowKey]) === rowId ? { ...r, [field]: next } : r,
                  ),
                })),
              }
            : old,
      );
    };
    patchRow(value);
    try {
      await onUpdate(rowId, { [field]: value } as Partial<R>);
      refreshList();
      toast.success(t('saveToast.saved'));
    } catch (err) {
      patchRow(prevValue);
      toast.error(t('saveToast.saveError'), err instanceof Error ? err.message : undefined);
    }
  }, [onUpdate, rows, rowKey, queryClient, dataQueryKey, refreshList, toast, t]);

  async function applyBulkEdit() {
    if (!onUpdate || !bulkEditField || selected.size === 0) return;
    const count = selected.size;
    try {
      await Promise.all([...selected].map((id) => onUpdate(id, { [bulkEditField]: bulkEditValue } as Partial<R>)));
      toast.success(t('saveToast.bulkSaved', { count }));
    } catch (err) {
      toast.error(t('saveToast.saveError'), err instanceof Error ? err.message : undefined);
    } finally {
      setShowBulkEdit(false);
      setBulkEditField('');
      setBulkEditValue('');
      setSelected(new Set());
      refreshList();
    }
  }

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
  // When the consumer resolves filters server-side, skip client post-filtering
  // entirely (the fetched page already reflects the active filter groups).
  const derivedRows = useDerivedRows(pageRows, serverFilter ? [] : filterGroups);
  // Apply per-column header filters (FN9) client-side over the derived rows
  // (only when column filters are enabled; server consumers filter server-side).
  const displayedRows = useMemo(
    () => {
      if (serverFilter) return pageRows;
      return !columnFiltersEnabled || Object.keys(colFilters).length === 0
        ? derivedRows
        : derivedRows.filter((r) => matchesColFilters(r, colFilters));
    },
    [serverFilter, pageRows, derivedRows, colFilters, columnFiltersEnabled],
  );

  // ── Keyboard shortcuts: Escape (close overlays) · ⌘C (copy TSV) ──
  useKeyboardShortcuts({
    onCloseOverlays: () => {
      setOpenMenu(null);
      setContextMenu(null);
      setShowColumnPanel(false);
      setShowFilterBuilder(false);
      setShowViewsPanel(false);
      setShowSettings(false);
      setShowOverflow(false);
      setShowBulkEdit(false);
    },
    onCopySelected: copyRowsToClipboard,
    hasSelection: selected.size > 0,
  });

  // Pagination helper — how many cursor pages are currently loaded.
  const loadedPagesCount = dataQuery.data?.pages.length ?? 0;

  // Jump to an arbitrary page for the Prime DataTable's native paginator.
  // Cursor data loads sequentially, so we fetch intermediate pages until the
  // target is available (or there are no more).
  const goToPage = useCallback(
    async (target: number) => {
      if (target < 0) return;
      let loaded = dataQuery.data?.pages.length ?? 0;
      let canFetchMore = dataQuery.hasNextPage;
      let guard = 0;
      while (target > loaded - 1 && canFetchMore && guard < 1000) {
        const res = await dataQuery.fetchNextPage();
        const next = res.data?.pages.length ?? loaded;
        if (next <= loaded) break; // no progress — stop to avoid a loop
        loaded = next;
        canFetchMore = res.hasNextPage ?? false;
        guard += 1;
      }
      setCurrentPage(Math.max(0, Math.min(target, loaded - 1)));
    },
    [dataQuery, setCurrentPage],
  );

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
  // Build the full-dataset server export URL from the active query + visible cols.
  const buildServerExportUrl = useCallback(
    (format: 'csv' | 'xlsx'): string | null => {
      if (!serverExportEndpoint) return null;
      const p = new URLSearchParams();
      if (sort) p.set('sort', `${sort.field}:${sort.dir}`);
      if (debouncedSearch) p.set('search', debouncedSearch);
      for (const [k, v] of Object.entries(filters)) {
        if (v !== undefined && v !== null && v !== '') p.set(k, String(v));
      }
      if (serverFilter && filterGroups.length > 0) p.set('filter', encodeFilterGroups(filterGroups));
      const cols = columns.filter((c) => !c.hidden).map((c) => c.key).join(',');
      if (cols) p.set('columns', cols);
      p.set('format', format);
      return `${serverExportEndpoint}?${p.toString()}`;
    },
    [serverExportEndpoint, sort, debouncedSearch, filters, serverFilter, filterGroups, columns],
  );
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
  const enableVirtual = effectiveViewMode === 'table' && !effectiveGroupBy && !hasExpandableRows && scrollMode !== 'paginate' && displayedRows.length > 100;
  // ── Kanban lane pagination ──────────────────────────────
  const isKanban = effectiveViewMode === 'kanban' && !!kanbanGroupBy;
  const { visibleLanes, hasMoreLanes, loadMoreLanes } = useLanes(
    isKanban ? displayedRows : [],
    kanbanGroupBy ?? '',
    pageSize,
  );
  // For kanban: only show rows that belong to visible lanes
  const kanbanRows = useMemo(() => {
    if (!isKanban) return displayedRows;
    if (!hasMoreLanes && visibleLanes.length === 0) return displayedRows;
    const laneValues = new Set(visibleLanes.map((l) => l.value));
    return displayedRows.filter((r) => laneValues.has(String(r[kanbanGroupBy!])));
  }, [isKanban, displayedRows, visibleLanes, hasMoreLanes, kanbanGroupBy]);
  // Explicit kanban lanes from the group-by column's options (e.g. status →
  // active/inactive), so all known lanes render even when the loaded rows only
  // contain one value. Falls back to row-derived lanes when the column has none.
  const kanbanLanes = useMemo(() => {
    if (!kanbanGroupBy) return undefined;
    const col = columns.find((c) => c.key === kanbanGroupBy);
    const opts = col?.filterOptions;
    if (!opts || opts.length === 0) return undefined;
    return opts.map((o) => ({ value: o.value, label: o.label }));
  }, [columns, kanbanGroupBy]);
  // Selection UI is opt-in: only render checkboxes when selection mode is on.
  const hasCheckboxCol = selectionMode && !!(bulkActions || showCheckboxes || enableBulkEdit);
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
        onClick: emptyStateCta.onClick ?? (() => router.push(emptyStateCta.href)),
      }}
    />
  ) : (
    <EmptyStatePrimitive icon="inbox" title={t('noResults')} />
  );

  const bulkConfirm = pendingBulk?.action.confirm;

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


      {/* ── Toolbar ── */}
      <Toolbar
        minimal={minimal}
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
        isRefreshing={isRefreshing}
        showSettings={showSettings}
        setShowSettings={setShowSettings}
        scrollMode={scrollMode}
        setScrollMode={setScrollMode}
        summaryRow={summaryRow}
        summaryRowVisible={summaryRowVisible}
        setSummaryRowVisible={setSummaryRowVisible}
        autoRefresh={autoRefresh}
        setAutoRefresh={setAutoRefresh}
        selectionMode={selectionMode}
        setSelectionMode={setSelectionMode}
        columnFiltersEnabled={columnFiltersEnabled}
        setColumnFiltersEnabled={setColumnFiltersEnabled}
        persistEnabled={persistence.enabled}
        setPersistEnabled={persistence.setEnabled}
        onResetPrefs={persistence.reset}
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
        serverExportUrl={serverExportEndpoint ? buildServerExportUrl : undefined}
        onCopyTsv={copyRowsToClipboard}
        showOverflow={showOverflow}
        setShowOverflow={setShowOverflow}
        onOpenColumnPanelMobile={() => setShowColumnPanel(true)}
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
      {/* ── Bulk action bar ── (only in selection mode) */}
      {selectionMode && selected.size > 0 && (bulkActions || (enableBulkEdit && editableColumns.length > 0)) && (
        <div className={cl.bulkBar}>
          <span className={cl.bulkCount}>{t('bulk.selected', { count: selected.size })}</span>
          <span className="grow" />
          {/* Edit before destructive actions, matching the prototype's selection bar. */}
          {enableBulkEdit && editableColumns.length > 0 && (
            <button type="button" onClick={() => { setBulkEditField(editableColumns[0]?.key ?? ''); setShowBulkEdit(true); }}>
              <Icon name="edit" size={13} style={{ marginInlineEnd: 5 }} />
              {t('bulk.edit')}
            </button>
          )}
          {(bulkActions ?? []).map((a) => (
            <button
              key={a.label}
              type="button"
              onClick={() => {
                const ids = [...selected];
                if (a.confirm) setPendingBulk({ action: a, ids });
                else runBulkAction(a, ids);
              }}
              className={a.danger ? cl.bulkBtnDanger : undefined}
            >
              {a.icon && <Icon name={a.icon} size={13} style={{ marginInlineEnd: 5 }} />}
              {a.label}
            </button>
          ))}
          <button type="button" className={cl.bulkClear} onClick={() => setSelected(new Set())} aria-label={t('bulk.clear')} title={t('bulk.clear')}>
            <Icon name="x" size={15} />
          </button>
        </div>
      )}

      {/* ── View renderers ── */}
      {effectiveViewMode === 'kanban' && kanbanGroupBy ? (
        <KanbanView
          // With explicit lanes, render all rows (each lane filters itself) and
          // skip the data-derived lane pagination; otherwise keep the paginated set.
          rows={kanbanLanes ? displayedRows : kanbanRows}
          columns={visibleCols}
          rowKey={rowKey}
          groupBy={kanbanGroupBy}
          lanes={kanbanLanes}
          rowActions={rowActions}
          onUpdate={onUpdate}
          onRowClick={onRowClick}
          emptyNode={isEmpty ? EmptyState : undefined}
          hasMoreLanes={kanbanLanes ? undefined : hasMoreLanes}
          loadMoreLanes={kanbanLanes ? undefined : loadMoreLanes}
          scrollMode={scrollMode}
          onLoadMore={() => void dataQuery.fetchNextPage()}
        />
      ) : effectiveViewMode === 'card' ? (
        <div className="relative flex flex-col flex-1 min-h-0">
          <div ref={cardScroll.ref} onScroll={cardScroll.onScroll} className="flex-1 min-h-0 overflow-auto">
            {renderCard ? (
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
            )}
          </div>
          <BackToTop show={cardScroll.show} onClick={cardScroll.toTop} />
        </div>
      ) : usePrimeDataTable ? (
        <DataTablePrimeView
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
          colFilters={colFilters}
          onColFilter={columnFiltersEnabled ? onColFilter : undefined}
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
          commitEdit={commitEdit}
          hasOnUpdate={!!onUpdate}
          onRowClick={onRowClick}
          startColumnResize={startColumnResize}
          setContextMenu={setContextMenu}
          setOpenMenu={setOpenMenu}
          emptyState={EmptyState}
          onRetry={() => void dataQuery.refetch()}
          paginated={scrollMode === 'paginate' && effectiveViewMode !== 'kanban'}
          first={currentPage * pageSize}
          rowsPerPage={pageSize}
          totalRecords={total ?? loadedPagesCount * pageSize + (dataQuery.hasNextPage ? pageSize : 0)}
          totalKnown={total !== undefined}
          currentPageReportTemplate={`{first}–{last} ${t('footer.of')} {totalRecords}`}
          onPageChange={goToPage}
          rowsPerPageOptions={pageSizes}
          onRowsPerPageChange={(rows) => setPageSize(rows)}
          setSelected={setSelected}
          setColumns={setColumns}
        />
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
          colFilters={colFilters}
          onColFilter={columnFiltersEnabled ? onColFilter : undefined}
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
          commitEdit={commitEdit}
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
      <div className={cl.footer}>
        {/* The total is shown inside the PrimeReact paginator's CurrentPageReport
            ("1–25 of N") when paginated, so the loose footer count is only shown
            for non-paginated views to avoid duplicating it. */}
        {total !== undefined && !(scrollMode === 'paginate' && effectiveViewMode !== 'kanban' && usePrimeDataTable) && (
          <span className={cl.footerCount}>{t('footer.total', { count: formatCount(total) })}</span>
        )}
        {filterGroups.length > 0 && (
          <span className={cl.footerCount}>
            {t('footer.afterFilters', { shown: displayedRows.length, total: rows.length })}
          </span>
        )}

        {/* Pagination — PrimeReact Basic paginator (prev / report / next). Data is
            cursor-loaded sequentially, so advancing fetches the next page. */}
        {scrollMode === 'paginate' && effectiveViewMode !== 'kanban' && !usePrimeDataTable && (
          <Paginator
            first={currentPage * pageSize}
            rows={pageSize}
            totalRecords={total ?? rows.length + (dataQuery.hasNextPage ? pageSize : 0)}
            template="PrevPageLink CurrentPageReport NextPageLink"
            className="ml-auto border-0 bg-transparent p-0"
            onPageChange={(e: PaginatorPageChangeEvent) => {
              const target = e.page;
              if (target > loadedPagesCount - 1 && dataQuery.hasNextPage) {
                void dataQuery.fetchNextPage().then(() => setCurrentPage(target));
              } else {
                setCurrentPage(target);
              }
            }}
          />
        )}

        {loading && rows.length === 0 && (
          <span className={cl.footerLoading}>{t('loadingEllipsis')}</span>
        )}
      </div>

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
      />

      {/* ── FilterBuilder modal (gallium Modal primitive) ── */}
      <Modal
        open={showFilterBuilder}
        onClose={() => setShowFilterBuilder(false)}
        title={t('filter.builderTitle')}
        sub={t('filter.builderSub')}
        icon="filter"
        size="lg"
        footer={
          <>
            <button
              type="button"
              onClick={() => setDraftFilterGroups([])}
              className="g-btn g-btn-text"
              disabled={draftFilterGroups.length === 0}
            >
              {t('clearAll')}
            </button>
            <span className="spacer" />
            <button type="button" onClick={() => setShowFilterBuilder(false)} className="g-btn g-btn-secondary">
              {t('filterCancel')}
            </button>
            <button type="button" onClick={applyFilterDraft} className="g-btn g-btn-primary">
              {t('filterApply')}
            </button>
          </>
        }
      >
        <FilterBuilder
          columns={columns.some((c) => c.filterable) ? columns.filter((c) => c.filterable) : columns}
          groups={draftFilterGroups}
          onChange={setDraftFilterGroups}
        />
      </Modal>

      {/* ── Columns panel (drag reorder + pin + visibility) ── */}
      {showColumnPanel && (
        <ColumnsPanel
          columns={columns}
          onClose={() => setShowColumnPanel(false)}
          onApply={applyColumnsPanel}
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

      {/* ── Bulk action confirmation ── */}
      {pendingBulk && bulkConfirm && (
        <ConfirmDialog
          open
          tone={pendingBulk.action.danger ? 'danger' : 'default'}
          title={bulkConfirm.title}
          message={bulkConfirm.message}
          confirmLabel={bulkConfirm.confirmLabel}
          cancelLabel={bulkConfirm.cancelLabel}
          onConfirm={() => {
            runBulkAction(pendingBulk.action, pendingBulk.ids);
            setPendingBulk(null);
          }}
          onCancel={() => setPendingBulk(null)}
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
