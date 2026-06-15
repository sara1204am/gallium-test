'use client';

import { useCallback, useMemo, useState, useRef, useEffect } from 'react';
import type { RefObject, ReactNode, Dispatch, SetStateAction } from 'react';
import { useTranslations } from 'next-intl';
import { DataTable } from 'primereact/datatable';
import type { DataTableRowClickEvent } from 'primereact/datatable';
import { Column } from 'primereact/column';
import type {
  BrowserColumn,
  Row,
  RowAction,
  RowHighlightRule,
  SummaryConfig,
} from '../types';
import { EmptyState, ErrorBox } from '@/components/databrowser-ui';
import { CellContent } from './CellContent';

// ─── Props (must match TableViewProps exactly for drop-in compatibility) ─────

type TableItem<R extends Row> =
  | { kind: 'group'; group: { value: string; rows: R[] } }
  | { kind: 'row'; row: R };

interface DataTablePrimeViewProps<R extends Row> {
  title?: string;
  moduleId: string;
  density: 'compact' | 'normal' | 'comfortable';
  rowKey: keyof R;
  pinnedCols: BrowserColumn<R>[];
  unpinnedCols: BrowserColumn<R>[];
  visibleCols: BrowserColumn<R>[];
  colSpan: number;
  displayedRows: R[];
  tableItems: TableItem<R>[];
  virtualRows: R[];
  sort?: { field: string; dir: 'asc' | 'desc' };
  toggleSort: (field: string) => void;
  selected: Set<string>;
  allSelected: boolean;
  toggleRow: (id: string) => void;
  toggleAll: () => void;
  hasCheckboxCol: boolean;
  hasExpandableRows: boolean;
  rowActions?: RowAction<R>[];
  highlightRules: RowHighlightRule<R>[];
  loading: boolean;
  isEmpty: boolean;
  error: string | null;
  loadingMore?: boolean;
  hasMore?: boolean;
  onLoadMore?: () => void;
  infiniteSentinelRef?: RefObject<HTMLDivElement | null>;
  // Native DataTable paginator (scrollMode === 'paginate').
  paginated?: boolean;
  first?: number;
  rowsPerPage?: number;
  totalRecords?: number;
  totalKnown?: boolean;
  onPageChange?: (page: number) => void;
  rowsPerPageOptions?: number[];
  onRowsPerPageChange?: (rows: number) => void;
  colFilters?: Record<string, unknown>;
  onColFilter?: (key: string, value: unknown) => void;
  isStale?: boolean;
  enableVirtual: boolean;
  containerRef: RefObject<HTMLDivElement | null>;
  paddingTop: number;
  paddingBottom: number;
  rowHeight: number;
  collapsedGroups: Set<string>;
  setCollapsedGroups: (updater: (prev: Set<string>) => Set<string>) => void;
  expandedRows: Set<string>;
  setExpandedRows: (updater: (prev: Set<string>) => Set<string>) => void;
  renderExpandedRow?: (row: R) => ReactNode;
  summaryRow?: SummaryConfig<R> | boolean;
  summaryRowVisible: boolean;
  summaryCells: Map<string, ReactNode>;
  editingCell: { rowId: string; field: string } | null;
  editValue: string;
  setEditValue: (v: string) => void;
  startEdit: (rowId: string, field: string, value: unknown) => void;
  commitEdit: (rowId: string, field: string) => Promise<void>;
  cancelEdit: () => void;
  hasOnUpdate: boolean;
  onRowClick?: (row: R) => void;
  startColumnResize: (e: React.MouseEvent, key: string) => void;
  setContextMenu: (v: { x: number; y: number; row: R } | null) => void;
  setOpenMenu: (updater: (prev: { id: string; x: number; y: number } | null) => { id: string; x: number; y: number } | null) => void;
  emptyState: ReactNode;
  onRetry: () => void;
  setSelected: Dispatch<SetStateAction<Set<string>>>;
  setColumns: Dispatch<SetStateAction<BrowserColumn<R>[]>>;
}

// ─── Helpers ─────────────────────────────────────────────────────────────────

function filterMatchMode(filterType?: string): string {
  switch (filterType) {
    case 'select': return 'equals';
    case 'boolean': return 'equals';
    case 'number': return 'gte';
    case 'date-range': return 'gte';
    default: return 'contains';
  }
}

function getFilterType(col: BrowserColumn): string | undefined {
  if (!col.filterable) return undefined;
  return col.filterType;
}

// ─── Component ───────────────────────────────────────────────────────────────

export function DataTablePrimeView<R extends Row>({
  title,
  moduleId,
  density,
  rowKey,
  pinnedCols,
  unpinnedCols,
  visibleCols,
  displayedRows: unfilteredDisplayedRows,
  sort,
  toggleSort,
  selected,
  allSelected,
  toggleRow,
  toggleAll,
  hasCheckboxCol,
  hasExpandableRows,
  rowActions,
  highlightRules,
  loading,
  isEmpty,
  error,
  loadingMore,
  hasMore,
  onLoadMore,
  infiniteSentinelRef,
  paginated = false,
  first = 0,
  rowsPerPage = 25,
  totalRecords,
  totalKnown = false,
  onPageChange,
  rowsPerPageOptions,
  onRowsPerPageChange,
  colFilters,
  onColFilter,
  isStale,
  enableVirtual,
  containerRef,
  paddingTop,
  rowHeight,
  collapsedGroups,
  setCollapsedGroups,
  expandedRows,
  setExpandedRows,
  renderExpandedRow,
  summaryRow,
  summaryRowVisible,
  summaryCells,
  editingCell,
  editValue,
  setEditValue,
  startEdit,
  commitEdit,
  cancelEdit,
  hasOnUpdate,
  onRowClick,
  startColumnResize,
  setContextMenu,
  setOpenMenu,
  emptyState,
  onRetry,
  setSelected,
  setColumns,
}: DataTablePrimeViewProps<R>) {
  const t = useTranslations('dataBrowser');
  // ── Sort ──────────────────────────────────────────────────
  const sortField = sort?.field;
  const sortOrder = sort ? (sort.dir === 'asc' ? 1 : -1) : 0;

  const handleSort = useCallback(
    (e: { sortField: string }) => {
      toggleSort(e.sortField);
    },
    [toggleSort],
  );

  // ── Selection ─────────────────────────────────────────────
  const selection = useMemo(
    () => unfilteredDisplayedRows.filter((r) => selected.has(String(r[rowKey]))),
    [unfilteredDisplayedRows, selected, rowKey],
  );

  const handleSelectionChange = useCallback(
    (e: { value: R[] }) => {
      const ids = (e.value as R[]).map((r) => String(r[rowKey]));
      setSelected(() => new Set(ids));
    },
    [rowKey, setSelected],
  );

  // ── Column resize ─────────────────────────────────────────
  const handleResizeEnd = useCallback(
    (e: { element: HTMLElement; column: { props: { field?: string } } }) => {
      const field = e.column.props.field;
      const newWidth = e.element.getBoundingClientRect().width;
      if (!field || !newWidth) return;
      setColumns((prev) =>
        prev.map((c) =>
          c.key === field ? { ...c, width: Math.round(newWidth) } : c,
        ),
      );
    },
    [setColumns],
  );

  // ── Row expansion ─────────────────────────────────────────
  // Convert Set<string> → array of row objects for PrimeReact
  const primeExpandedRows = useMemo(
    () => unfilteredDisplayedRows.filter((r) => expandedRows.has(String(r[rowKey]))),
    [unfilteredDisplayedRows, expandedRows, rowKey],
  );

  const handleRowToggle = useCallback(
    (e: { data: R[] }) => {
      const ids = (e.data as R[]).map((r) => String(r[rowKey]));
      setExpandedRows(() => new Set(ids));
    },
    [rowKey, setExpandedRows],
  );

  // ── Row expansion template ────────────────────────────────
  const rowExpansionTemplate = useCallback(
    (row: R) => {
      if (renderExpandedRow) return renderExpandedRow(row);
      // Default: show all columns in a detail grid
      return (
        <div className="p-4" style={{ display: 'grid', gridTemplateColumns: 'auto 1fr', gap: '6px 16px', fontSize: 13 }}>
          {visibleCols.map((col) => (
            <div key={col.key} style={{ display: 'contents' }}>
              <span style={{ fontWeight: 600, color: 'var(--g-muted)' }}>{col.header}</span>
              <span style={{ color: 'var(--g-text-2)' }}>
                {col.render ? col.render(row[col.key], row) : String(row[col.key] ?? '—')}
              </span>
            </div>
          ))}
        </div>
      );
    },
    [renderExpandedRow, visibleCols],
  );

  // ── Grouping ──────────────────────────────────────────────
  // For collapsed groups: filter them out from the displayed data.
  // The orchestrator provides `effectiveGroupBy` through the `collapsedGroups`
  // prop and the data already reflects the grouping via `tableItems`.
  // If collapsed groups exist, we filter rows OUT of the data sent to DataTable.
  const displayedRows = useMemo(() => {
    if (collapsedGroups.size === 0) return unfilteredDisplayedRows;
    return unfilteredDisplayedRows.filter((row) => {
      for (const col of visibleCols) {
        const val = String(row[col.key] ?? '');
        if (collapsedGroups.has(val)) return false;
      }
      return true;
    });
  }, [unfilteredDisplayedRows, collapsedGroups, visibleCols]);

  // ── Highlight rules ───────────────────────────────────────
  const rowClassName = useCallback(
    (row: R) => {
      const rule = highlightRules.find((r) => r.predicate(row));
      return rule?.className ?? '';
    },
    [highlightRules],
  );

  // ── Row click ─────────────────────────────────────────────
  const handleRowClick = useCallback(
    (e: DataTableRowClickEvent) => {
      onRowClick?.(e.data as R);
    },
    [onRowClick],
  );

  // ── Render column body ───────────────────────────────────
  const colBody = (col: BrowserColumn<R>) => (row: R) => {
    const rowId = String(row[rowKey]);
    if (col.editable && hasOnUpdate) {
      return (
        <CellContent
          row={row}
          col={col}
          rowId={rowId}
          editingCell={editingCell}
          editValue={editValue}
          setEditValue={setEditValue}
          onStartEdit={startEdit}
          onCommitEdit={commitEdit}
          onCancelEdit={cancelEdit}
          hasOnUpdate={hasOnUpdate}
        />
      );
    }
    return col.render ? col.render(row[col.key], row) : String(row[col.key] ?? '—');
  };

  // ── Density ──────────────────────────────────────────────
  const densityClass = density === 'compact' ? 'p-datatable-sm' : density === 'comfortable' ? 'p-datatable-lg' : '';

  // ── Summary footer ───────────────────────────────────────
  // The PrimeReact view renders the summary row as per-column `<Column footer>`
  // (the legacy TableView used a custom <tr>). Works for paginate + infinite:
  // `summaryCells` is derived from the displayed rows by the orchestrator.
  const showFooter = !!summaryRow && summaryRowVisible && displayedRows.length > 0;
  const summaryLabel =
    typeof summaryRow === 'object' && summaryRow?.label ? summaryRow.label : t('summary.label');
  const footerFor = (col: BrowserColumn<R>, colIndex: number): ReactNode => {
    if (!showFooter) return undefined;
    const cell = summaryCells.get(col.key);
    if (cell !== undefined && cell !== null && cell !== '') return cell;
    if (colIndex === 0) return <span style={{ color: 'var(--g-muted)' }}>{`Σ ${summaryLabel}`}</span>;
    return undefined;
  };

  // ── Frozen width ─────────────────────────────────────────
  const frozenWidth = useMemo(() => {
    if (pinnedCols.length === 0) return undefined;
    const total = pinnedCols.reduce(
      (sum, col) => sum + (typeof col.width === 'number' ? col.width : 150),
      0,
    );
    const checkboxWidth = hasCheckboxCol ? 44 : 0;
    return `${total + checkboxWidth}px`;
  }, [pinnedCols, hasCheckboxCol]);

  const hasPinned = pinnedCols.length > 0;
  const pinnedKeys = useMemo(
    () => new Set(pinnedCols.map((c) => c.key)),
    [pinnedCols],
  );

  // ── Back to top + infinite scroll ──────────────────────────
  const dataTableRef = useRef<DataTable<R[]>>(null);
  const [showBackTop, setShowBackTop] = useState(false);
  // Keep latest load-more state in a ref so the scroll listener (bound once)
  // always reads fresh values without re-attaching on every render.
  const loadMoreRef = useRef({ hasMore, loadingMore, onLoadMore });
  loadMoreRef.current = { hasMore, loadingMore, onLoadMore };
  const scrollToTop = useCallback(() => {
    const el = dataTableRef.current?.getElement();
    if (!el) return;
    const wrapper = el.querySelector('.p-datatable-wrapper') as HTMLElement | null;
    if (wrapper) {
      wrapper.scrollTo({ top: 0, behavior: 'smooth' });
    } else {
      el.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }, []);
  // Listen for scroll inside the DataTable wrapper for both the back-to-top
  // button and infinite-scroll loading. Re-binds when rows first appear so the
  // listener attaches to the real `.p-datatable-wrapper` scroll container
  // (which only exists once `scrollHeight="flex"` has a bounded height — see
  // the `.p-datatable.g-db-table` flex rule in prime-datatable-gallium.css).
  const hasRows = displayedRows.length > 0;
  useEffect(() => {
    const el = dataTableRef.current?.getElement();
    if (!el) return;
    const wrapper = el.querySelector('.p-datatable-wrapper') as HTMLElement | null;
    const target = wrapper || el;
    const handler = () => {
      setShowBackTop(target.scrollTop > 320);
      // Infinite scroll: only load the next page once the user has scrolled
      // through the already-loaded rows and reached the bottom (no early
      // prefetch, so the remaining loaded records are shown first).
      const atBottom =
        target.scrollHeight - target.scrollTop - target.clientHeight <= 8;
      if (!atBottom) return;
      const { hasMore: more, loadingMore: busy, onLoadMore: load } = loadMoreRef.current;
      if (more && !busy && load) load();
    };
    // Run once in case the first page is shorter than the viewport.
    handler();
    target.addEventListener('scroll', handler, { passive: true });
    return () => target.removeEventListener('scroll', handler);
  }, [hasRows]);

  // ── Virtual scroll ─────────────────────────────────────────
  const virtualScrollerOptions = useMemo(() => {
    if (!enableVirtual) return undefined;
    return {
      itemSize: rowHeight,
      delay: 150,
      showLoader: false,
      lazy: hasMore && !!onLoadMore,
      onLazyLoad: hasMore && onLoadMore
        ? () => { onLoadMore(); }
        : undefined,
    };
  }, [enableVirtual, rowHeight, hasMore, onLoadMore]);

  return (
    <div className="relative flex flex-col flex-1 min-h-0">
      {isStale && <div className="g-stalebar shrink-0" />}

      {error && !isEmpty && (
        <div className="p-4 shrink-0" role="alert">
          <ErrorBox
            title="Error"
            message={error}
            retryLabel="Retry"
            onRetry={onRetry}
          />
        </div>
      )}

      <DataTable
        ref={dataTableRef}
        value={displayedRows}
        className={`g-db-table ${densityClass}`}
        dataKey={String(rowKey)}
        scrollable
        scrollHeight="flex"
        size={
          density === 'compact'
            ? 'small'
            : density === 'comfortable'
              ? 'large'
              : 'normal'
        }
        showGridlines={false}
        stripedRows={false}
        loading={loading && displayedRows.length === 0}
        emptyMessage={isEmpty ? emptyState : undefined}
        sortField={sortField}
        sortOrder={sortOrder}
        onSort={handleSort}
        sortMode="single"
        // `checkbox` mode: only the checkbox column selects — a row-body click
        // never toggles selection, so it is free to navigate to the detail view
        // (and editable cells can edit) without crossing wires.
        selectionMode="checkbox"
        selection={selection}
        onSelectionChange={handleSelectionChange}
        resizableColumns
        columnResizeMode="fit"
        onColumnResizeEnd={handleResizeEnd}
        frozenWidth={frozenWidth}
        onRowClick={handleRowClick}
        expandedRows={
          hasExpandableRows && renderExpandedRow ? primeExpandedRows : undefined
        }
        onRowToggle={hasExpandableRows ? handleRowToggle : undefined}
        rowExpansionTemplate={
          hasExpandableRows ? rowExpansionTemplate : undefined
        }
        rowClassName={rowClassName}
        virtualScrollerOptions={virtualScrollerOptions}
        paginator={paginated}
        lazy={paginated || undefined}
        first={paginated ? first : undefined}
        rows={paginated ? rowsPerPage : undefined}
        totalRecords={paginated ? totalRecords : undefined}
        rowsPerPageOptions={paginated ? rowsPerPageOptions : undefined}
        onPage={
          paginated
            ? (e: { page?: number; rows?: number }) => {
                if (e.rows != null && e.rows !== rowsPerPage) onRowsPerPageChange?.(e.rows);
                else onPageChange?.(e.page ?? 0);
              }
            : undefined
        }
        paginatorTemplate={
          paginated
            ? totalKnown
              ? 'FirstPageLink PrevPageLink PageLinks NextPageLink LastPageLink CurrentPageReport RowsPerPageDropdown'
              : 'FirstPageLink PrevPageLink CurrentPageReport NextPageLink RowsPerPageDropdown'
            : undefined
        }
      >
        {hasCheckboxCol && (
          <Column
            key="__checkbox"
            selectionMode="multiple"
            headerStyle={{ width: 44, minWidth: 44 }}
            bodyStyle={{ textAlign: 'center' }}
            frozen={hasPinned}
            alignFrozen="left"
          />
        )}

        {hasExpandableRows && (
          <Column
            key="__expand"
            headerStyle={{ width: 44, minWidth: 44 }}
            bodyStyle={{ textAlign: 'center' }}
            frozen={hasPinned}
            alignFrozen="left"
          />
        )}

        {visibleCols.map((col, colIndex) => (
          <Column
            key={col.key}
            field={col.key}
            header={col.header}
            body={colBody(col)}
            footer={showFooter ? footerFor(col, colIndex) : undefined}
            sortable={col.sortable}
            frozen={pinnedKeys.has(col.key) || undefined}
            alignFrozen={pinnedKeys.has(col.key) ? 'left' : undefined}
            filter={col.filterable || undefined}
            filterMatchMode={
              col.filterable ? filterMatchMode(col.filterType) : undefined
            }
            filterPlaceholder={col.filterable ? `Filter ${col.header}` : undefined}
            style={{
              width: col.width,
              minWidth: col.minWidth,
              maxWidth: col.maxWidth,
            }}
          />
        ))}

        {rowActions && (
          <Column
            key="__actions"
            headerStyle={{ width: 60, minWidth: 60 }}
            bodyStyle={{ textAlign: 'right' }}
            body={(row: R) => (
              <button
                type="button"
                className="g-rowbtn"
                onClick={(e) => {
                  const id = String(row[rowKey]);
                  const rect = e.currentTarget.getBoundingClientRect();
                  setOpenMenu((prev) =>
                    prev?.id === id
                      ? null
                      : { id, x: rect.right - 140, y: rect.bottom + 4 },
                  );
                }}
                aria-label="Row actions"
              >
                ⋮
              </button>
            )}
          />
        )}
      </DataTable>

      {/* Infinite-scroll skeleton: ghost rows aligned to the columns, shown
          while the next page is fetched (mirrors the legacy TableView loading
          affordance). Rendered as a shrink-0 sibling so it stays visible below
          the flex:1 table, continuing the row grid. */}
      {loadingMore && (
        <div className="shrink-0 overflow-hidden" style={{ background: 'var(--g-surface)' }} aria-hidden>
          {Array.from({ length: 3 }, (_, i) => (
            <div
              key={`skeleton-${i}`}
              style={{
                display: 'flex',
                alignItems: 'center',
                height: rowHeight,
                borderBottom: '1px solid var(--g-border-2)',
              }}
            >
              {hasCheckboxCol && (
                <div style={{ flex: '0 0 44px', display: 'flex', justifyContent: 'center' }}>
                  <div className="animate-pulse" style={{ width: 16, height: 16, borderRadius: 3, background: 'var(--g-border-2)' }} />
                </div>
              )}
              {hasExpandableRows && <div style={{ flex: '0 0 44px' }} />}
              {visibleCols.map((col, ci) => {
                const w = typeof col.width === 'number' ? col.width : undefined;
                return (
                  <div
                    key={col.key}
                    style={{ flex: w ? `0 0 ${w}px` : '1 1 0', minWidth: col.minWidth, padding: '0 16px' }}
                  >
                    <div
                      className="animate-pulse"
                      style={{
                        height: 12,
                        borderRadius: 4,
                        background: 'var(--g-border-2)',
                        width: `${[62, 78, 48, 84, 56, 68, 52][(i + ci) % 7]}%`,
                      }}
                    />
                  </div>
                );
              })}
              {rowActions && <div style={{ flex: '0 0 60px' }} />}
            </div>
          ))}
        </div>
      )}

      <button
        type="button"
        className={`g-back-top${showBackTop ? ' visible' : ''}`}
        onClick={scrollToTop}
        aria-label="Back to top"
        title="Back to top"
      >
        ▲
      </button>
    </div>
  );
}
