'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { DataBrowserCard } from './DataBrowserCard';
import { DataBrowserKanban } from './DataBrowserKanban';
import { DataBrowserAiPanel, type AiFieldDescriptor } from './DataBrowserAiPanel';
import { FilterBuilder } from './FilterBuilder';
import { exportToCsv } from './exportCsv';
import { exportToXlsx } from './exportXlsx';
import type {
  BrowserColumn,
  BulkAction,
  ColumnDef,
  DataPage,
  DataParams,
  EmptyStateCta,
  FilterGroup,
  Row,
  RowAction,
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
 * Ordering comparison for `gt`/`lt` filter conditions.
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
          case 'lt': return ordinalCompare(raw, cond.value) < 0;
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
  pageSizes = DEFAULT_PAGE_SIZES,
  syncUrl = false,
  renderCard,
  subToolbar,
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

  const menuRef = useRef<HTMLDivElement>(null);
  const contextMenuRef = useRef<HTMLDivElement>(null);
  const searchDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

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

  // Reset row selection whenever the result set changes (sort/filter/search).
  useEffect(() => {
    setSelected(new Set());
    setCurrentPage(0);
  }, [dataQueryKey]);

  // Reset page when scroll mode changes.
  useEffect(() => {
    setCurrentPage(0);
  }, [scrollMode]);

  // ── Close menus on Escape ──
  useEffect(() => {
    function onKeydown(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        setOpenMenu(null);
        setContextMenu(null);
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

  // ── Derived state ──
  const pageRows = scrollMode === 'paginate'
    ? (dataQuery.data?.pages[currentPage]?.rows ?? [])
    : rows;
  const displayedRows = applyFilterGroups(pageRows, filterGroups);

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
  const enableVirtual = effectiveViewMode === 'table' && displayedRows.length > 100;
  const hasCheckboxCol = !!(bulkActions || showCheckboxes);
  const colSpan =
    visibleCols.length + (hasCheckboxCol ? 1 : 0) + (rowActions ? 1 : 0);

  // ── Virtual scroll ──
  const { containerRef, virtualRows, paddingTop, paddingBottom } =
    useVirtualRows(displayedRows, enableVirtual);

  const isEmpty = !loading && displayedRows.length === 0;

  // ── Empty state node ──
  const EmptyState = (
    <div className={cl.emptyState}>
      <div className={cl.emptyIcon} aria-hidden="true">
        📋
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

      {/* ── AI panel (opt-in via `ai` prop) ── */}
      {ai && (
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
      <div className={cl.toolbar}>
        <input
          type="search"
          placeholder={t('searchPlaceholder')}
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Escape') setSearch('');
          }}
          className={cl.searchInput}
          aria-label={t('searchAriaLabel')}
        />

        {Object.keys(filters).length > 0 && (
          <div className={cl.filterChips}>
            {Object.entries(filters).map(([k, v]) => (
              <span key={k} className={cl.chip}>
                {k}: {String(v)}
                <button
                  type="button"
                  onClick={() => applyFilter(k, undefined)}
                  className={cl.chipRemove}
                  aria-label={t('chip.removeAriaLabel', { key: k })}
                >
                  ×
                </button>
              </span>
            ))}
            <button
              type="button"
              onClick={() => setFilters({})}
              className={cl.clearFilters}
            >
              {t('clearAll')}
            </button>
          </div>
        )}

        <div className={cl.toolbarRight}>
          {/* Page size */}
          <select
            value={pageSize}
            onChange={(e) => setPageSize(Number(e.target.value))}
            className={cl.pageSizeSelect}
            aria-label={t('pageSizeAriaLabel')}
          >
            {pageSizes.map((ps) => (
              <option key={ps} value={ps}>
                {t('pageSizeOption', { size: ps })}
              </option>
            ))}
          </select>

          {/* View mode toggles */}
          {!isMobile && (
            <fieldset className={cl.viewToggleGroup} aria-label={t('viewModeAriaLabel')}>
              {viewModes.map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setViewMode(m)}
                  className={[cl.viewToggleBtn, viewMode === m ? cl.viewToggleBtnActive : ''].join(' ')}
                  aria-pressed={viewMode === m}
                  title={m}
                >
                  {m === 'table' ? '☰' : m === 'card' ? '⊞' : '⊟'}
                </button>
              ))}
              {kanbanGroupBy && (
                <button
                  type="button"
                  onClick={() => setViewMode((v) => (v === 'kanban' ? (viewModes[0] ?? 'table') : 'kanban'))}
                  className={[cl.viewToggleBtn, viewMode === 'kanban' ? cl.viewToggleBtnActive : ''].join(' ')}
                  aria-pressed={viewMode === 'kanban'}
                  title={t('viewKanban')}
                >
                  ⊟
                </button>
              )}
            </fieldset>
          )}

          <div className={cl.popoverWrap}>
            <button
              type="button"
              onClick={() => { setShowColumnPanel((v) => !v); setShowFilterBuilder(false); setShowViewsPanel(false); }}
              className={cl.toolbarBtn}
            >
              {t('columnsBtn')}
            </button>
            {showColumnPanel && (
              <div className={cl.popover} style={{ minWidth: 220 }}>
                <div className={cl.panelTitle}>{t('columnsBtn')}</div>
                <div className={[cl.columnList, 'max-h-72 overflow-y-auto'].join(' ')}>
                  {columns.map((c) => (
                    <label key={c.key} className={cl.columnItem}>
                      <input
                        type="checkbox"
                        checked={!c.hidden}
                        onChange={() => toggleColumnVisibility(c.key)}
                      />
                      <span className={cl.columnItemLabel}>{c.header}</span>
                      <button
                        type="button"
                        onClick={() => toggleColumnPin(c.key)}
                        className={cl.pinBtn}
                        title={c.pinned === 'left' ? t('column.unpin') : t('column.pinLeft')}
                        aria-label={c.pinned === 'left' ? t('column.unpinAriaLabel') : t('column.pinLeftAriaLabel')}
                      >
                        {c.pinned === 'left' ? '📌' : '📍'}
                      </button>
                    </label>
                  ))}
                </div>
              </div>
            )}
          </div>

          <div className={cl.popoverWrap}>
            <button
              type="button"
              onClick={() => { setShowFilterBuilder((v) => !v); setShowColumnPanel(false); setShowViewsPanel(false); }}
              className={cl.toolbarBtn}
            >
              {t('filterBtn')}
            </button>
            {showFilterBuilder && (
              <div className={cl.popover} style={{ minWidth: 360 }}>
                <FilterBuilder columns={columns} groups={filterGroups} onChange={setFilterGroups} />
                {filterGroups.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setFilterGroups([])}
                    className={[cl.clearFilters, 'mt-2'].join(' ')}
                  >
                    {t('clearFilters')}
                  </button>
                )}
              </div>
            )}
          </div>

          {exportFilename && (
            <>
              <button
                type="button"
                onClick={() => exportToCsv(exportFilename, columns as ColumnDef[], displayedRows)}
                className={cl.toolbarBtn}
              >
                {t('exportCsv')}
              </button>
              <button
                type="button"
                onClick={() => void exportToXlsx(exportFilename, columns as ColumnDef[], displayedRows)}
                className={cl.toolbarBtn}
              >
                {t('exportXlsx')}
              </button>
            </>
          )}

          <div className={cl.popoverWrap}>
            <button
              type="button"
              onClick={() => { setShowViewsPanel((v) => !v); setShowColumnPanel(false); setShowFilterBuilder(false); }}
              className={cl.toolbarBtn}
            >
              {t('viewsBtn')}
            </button>
            {showViewsPanel && (
              <div className={cl.popover} style={{ minWidth: 280 }}>
                <div className={cl.viewsPanelRow}>
                  <input
                    type="text"
                    placeholder={t('view.namePlaceholder')}
                    value={viewName}
                    onChange={(e) => setViewName(e.target.value)}
                    className={cl.viewNameInput}
                  />
                  <button
                    type="button"
                    onClick={handleSaveView}
                    disabled={!viewName.trim()}
                    className={cl.toolbarBtn}
                  >
                    {t('view.saveCurrent')}
                  </button>
                </div>
                {views.length > 0 && (
                  <div className={cl.viewsList}>
                    {views.map((v) => (
                      <div key={v.id} className={cl.viewItem}>
                        <button
                          type="button"
                          onClick={() => applyView(v.id)}
                          className={cl.viewNameBtn}
                        >
                          {v.name}
                        </button>
                        <button
                          type="button"
                          onClick={() => deleteView(v.id)}
                          className={cl.viewDeleteBtn}
                          aria-label={t('view.deleteAriaLabel')}
                        >
                          ×
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Refresh button */}
          <button
            type="button"
            onClick={refreshList}
            className={cl.iconBtn}
            title={t('refresh')}
            aria-label={t('refresh')}
          >
            ↺
          </button>

          {/* Settings button */}
          <div className={cl.popoverWrap}>
            <button
              type="button"
              onClick={() => { setShowSettings((v) => !v); setShowColumnPanel(false); setShowFilterBuilder(false); setShowViewsPanel(false); }}
              className={[cl.iconBtn, showSettings ? cl.iconBtnActive : ''].join(' ')}
              title={t('settings.title')}
              aria-label={t('settings.title')}
            >
              ⚙
            </button>
            {showSettings && (
              <div className={cl.popover} style={{ minWidth: 220, zIndex: 49 }}>
                <div className={cl.panelTitle}>{t('settings.title')}</div>
                <div className={cl.settingsSection}>
                  <div className={cl.settingsSectionTitle}>{t('settings.scrollMode')}</div>
                  <div className={cl.settingsOptions}>
                    <label className={cl.settingsOption}>
                      <input
                        type="radio"
                        name="scrollMode"
                        value="infinite"
                        checked={scrollMode === 'infinite'}
                        onChange={() => setScrollMode('infinite')}
                      />
                      <span>{t('settings.infinite')}</span>
                    </label>
                    <label className={cl.settingsOption}>
                      <input
                        type="radio"
                        name="scrollMode"
                        value="paginate"
                        checked={scrollMode === 'paginate'}
                        onChange={() => setScrollMode('paginate')}
                      />
                      <span>{t('settings.paginate')}</span>
                    </label>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* ── Popover backdrop — closes any open panel on outside click ── */}
      {(showColumnPanel || showFilterBuilder || showViewsPanel || showSettings) && (
        <div
          className="fixed inset-0 z-40"
          onClick={() => { setShowColumnPanel(false); setShowFilterBuilder(false); setShowViewsPanel(false); setShowSettings(false); }}
        />
      )}

      {subToolbar}

      {/* ── Column filter bar (simple per-column filters) ── */}
      {effectiveViewMode === 'table' && visibleCols.some((c) => c.filterable) && (
        <div className={cl.filterBar}>
          {visibleCols
            .filter((c) => c.filterable)
            .map((col) => (
              <label key={col.key} className={cl.filterField}>
                <span className={cl.filterLabel}>{col.header}</span>
                {col.filterType === 'select' ? (
                  <select
                    value={String(filters[col.key] ?? '')}
                    onChange={(e) => applyFilter(col.key, e.target.value || undefined)}
                    className={cl.filterInput}
                  >
                    <option value="">{t('filterSelectAll')}</option>
                    {(col.filterOptions ?? []).map((o) => (
                      <option key={o.value} value={o.value}>
                        {o.label}
                      </option>
                    ))}
                  </select>
                ) : (
                  <input
                    type="text"
                    value={String(filters[col.key] ?? '')}
                    onChange={(e) => applyFilter(col.key, e.target.value || undefined)}
                    className={cl.filterInput}
                    placeholder={t('filterPlaceholder')}
                  />
                )}
              </label>
            ))}
        </div>
      )}

      {/* ── Bulk action bar ── */}
      {selected.size > 0 && bulkActions && (
        <div className={cl.bulkBar}>
          <span className={cl.bulkCount}>{t('bulk.selected', { count: selected.size })}</span>
          {bulkActions.map((a) => (
            <button
              key={a.label}
              type="button"
              onClick={() => {
                void Promise.resolve(a.onClick([...selected])).then(() => {
                  refreshList();
                  setSelected(new Set());
                });
              }}
              className={a.danger ? cl.bulkBtnDanger : cl.bulkBtn}
            >
              {a.label}
            </button>
          ))}
          <button
            type="button"
            onClick={() => setSelected(new Set())}
            className={cl.bulkClear}
          >
            {t('bulk.clear')}
          </button>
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
        >
          <table className={cl.table}>
            <thead>
              <tr>
                {hasCheckboxCol && (
                  <th className={cl.thCheck}>
                    <input
                      type="checkbox"
                      checked={allSelected}
                      onChange={toggleAll}
                      aria-label={t('bulk.selectAllAriaLabel')}
                    />
                  </th>
                )}
                {pinnedCols.map((col) => (
                  <th
                    key={col.key}
                    className={`${cl.th} left-0`}
                    style={{ width: col.width, cursor: col.sortable ? 'pointer' : 'default' }}
                    onClick={col.sortable ? () => toggleSort(col.key) : undefined}
                  >
                    {col.header}
                    {sort?.field === col.key && (
                      <span className={cl.sortArrow}>{sort.dir === 'asc' ? ' ↑' : ' ↓'}</span>
                    )}
                  </th>
                ))}
                {unpinnedCols.map((col) => (
                  <th
                    key={col.key}
                    className={cl.th}
                    style={{ width: col.width, cursor: col.sortable ? 'pointer' : 'default' }}
                    onClick={col.sortable ? () => toggleSort(col.key) : undefined}
                  >
                    {col.header}
                    {sort?.field === col.key && (
                      <span className={cl.sortArrow}>{sort.dir === 'asc' ? ' ↑' : ' ↓'}</span>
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

              {(enableVirtual ? virtualRows : displayedRows).map((row) => {
                const id = String(row[rowKey]);
                const isSelected = selected.has(id);
                return (
                  <tr
                    key={id}
                    className={[cl.tr, isSelected ? cl.trSelected : '', onRowClick ? 'cursor-pointer' : 'cursor-default'].join(' ')}
                    style={enableVirtual ? { height: VIRTUAL_ROW_HEIGHT } : undefined}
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
                    {pinnedCols.map((col) => (
                      <td
                        key={col.key}
                        className={[cl.td, 'sticky left-0 z-[1]', enableVirtual ? 'overflow-hidden whitespace-nowrap' : ''].join(' ')}
                        style={{ background: isSelected ? 'color-mix(in srgb, var(--color-primary) 6%, var(--color-bg))' : 'var(--color-bg)' }}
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
                          hasOnUpdate={!!onUpdate}
                        />
                      </td>
                    ))}
                    {unpinnedCols.map((col) => (
                      <td
                        key={col.key}
                        className={[cl.td, enableVirtual ? 'overflow-hidden whitespace-nowrap' : ''].join(' ')}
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
                );
              })}

              {enableVirtual && paddingBottom > 0 && (
                <tr>
                  <td style={{ height: paddingBottom, padding: 0 }} colSpan={colSpan} />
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
              </div>
            </>
          );
        })(),
        document.body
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
            /* blur without commit — parent will see editingCell cleared on next blur */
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
      <span
        className={cl.editableCell}
        title={tCell('clickToEdit')}
        onClick={(e) => {
          e.stopPropagation();
          onStartEdit(rowId, col.key, row[col.key]);
        }}
      >
        {content}
      </span>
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

  toolbar: 'flex items-center gap-2 py-[10px] flex-wrap shrink-0',
  searchInput: 'border border-[var(--color-border)] rounded-[var(--radius)] px-[10px] py-[7px] text-sm min-w-[200px] flex-[0_1_240px] bg-[var(--color-bg)]',
  filterChips: 'flex gap-1.5 flex-wrap items-center',
  chip: 'flex items-center gap-1 bg-[var(--color-surface)] border border-[var(--color-border)] rounded-full px-2 py-0.5 text-xs',
  chipRemove: 'bg-transparent border-0 cursor-pointer p-0 leading-none text-[var(--color-muted)] text-sm',
  clearFilters: 'bg-transparent border-0 cursor-pointer text-xs text-[var(--color-muted)] underline p-0',
  toolbarRight: 'ml-auto flex gap-1.5 items-center flex-wrap',
  pageSizeSelect: 'border border-[var(--color-border)] rounded-[var(--radius)] px-2 py-[7px] text-xs bg-[var(--color-bg)] cursor-pointer',
  viewToggleGroup: 'flex border border-[var(--color-border)] rounded-[var(--radius)] overflow-hidden p-0 m-0',
  viewToggleBtn: 'bg-[var(--color-bg)] border-0 border-r border-[var(--color-border)] px-[9px] py-[5px] text-sm cursor-pointer leading-none',
  viewToggleBtnActive: 'bg-[var(--color-primary)] text-[var(--color-primary-fg)]',
  toolbarBtn: 'bg-[var(--color-bg)] border border-[var(--color-border)] rounded-[var(--radius)] px-3 py-[7px] text-[13px] cursor-pointer whitespace-nowrap text-[var(--color-fg)] hover:bg-[var(--color-surface)]',
  iconBtn: 'inline-flex items-center justify-center w-[34px] h-[34px] border border-[var(--color-border)] rounded-[var(--radius)] bg-[var(--color-bg)] cursor-pointer text-[16px] text-[var(--color-muted)] hover:bg-[var(--color-surface)]',
  iconBtnActive: 'bg-[var(--color-surface)] text-[var(--color-fg)]',

  settingsSection: 'flex flex-col gap-1.5',
  settingsSectionTitle: 'text-[11px] font-semibold text-[var(--color-muted)] uppercase tracking-[0.05em]',
  settingsOptions: 'flex flex-col gap-1',
  settingsOption: 'flex items-center gap-2 text-[13px] cursor-pointer',

  panel: 'border border-[var(--color-border)] rounded-[var(--radius)] p-3 mb-2 bg-[var(--color-bg)] flex flex-col gap-2 shrink-0',
  panelTitle: 'text-[13px] font-semibold mb-1',
  popoverWrap: 'relative',
  popover: 'absolute right-0 top-full mt-1.5 z-[49] bg-[var(--color-bg)] border border-[var(--color-border)] rounded-[var(--radius)] shadow-[0_8px_24px_rgba(0,0,0,0.12)] p-3 flex flex-col gap-2',
  columnList: 'flex flex-col gap-1',
  columnItem: 'flex items-center gap-2 cursor-pointer text-[13px]',
  columnItemLabel: 'flex-1',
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

  tableWrap: 'flex-1 min-h-0 overflow-auto border border-[var(--color-border)] rounded-[var(--radius)]',
  table: 'w-full border-collapse text-sm',
  thCheck: 'p-[10px_12px] bg-[var(--color-surface)] border-b-2 border-[var(--color-border)] w-10 sticky top-0 z-[3]',
  th: 'text-left px-[14px] py-[10px] bg-[var(--color-surface)] border-b-2 border-[var(--color-border)] font-semibold whitespace-nowrap select-none sticky top-0 z-[2]',
  sortArrow: 'text-[var(--color-primary)] ml-0.5',
  tr: 'border-b border-[var(--color-border)] transition-colors duration-100',
  trSelected: 'bg-[color-mix(in_srgb,var(--color-primary)_6%,transparent)]',
  tdCheck: 'p-[10px_12px]',
  td: 'px-[14px] py-[10px] align-middle',
  tdAction: 'p-[4px_8px] text-right',

  emptyCell: 'p-0',
  errorCell: 'text-center p-4 text-[var(--color-danger)] text-[13px]',

  emptyState: 'flex flex-col items-center py-12 px-4 gap-3',
  emptyIcon: 'text-[32px]',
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
  editableCell: 'cursor-text block min-h-[20px] border-b border-dashed border-[var(--color-border)]',

  footer: 'flex items-center gap-3 py-[10px] flex-wrap shrink-0',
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
};
