'use client';

import { useCallback, useMemo } from 'react';
import type { RefObject, ReactNode, Dispatch, SetStateAction } from 'react';
import { DataTable } from 'primereact/datatable';
import { Column } from 'primereact/column';
import type {
  BrowserColumn,
  Row,
  RowAction,
  RowHighlightRule,
  SummaryConfig,
} from '../types';
import { EmptyState, ErrorBox } from '@/components/databrowser-ui';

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
  setSelected: (updater: Set<string> | ((prev: Set<string>) => Set<string>)) => void;
  setColumns: Dispatch<SetStateAction<BrowserColumn<R>[]>>;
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
  displayedRows,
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
    () => displayedRows.filter((r) => selected.has(String(r[rowKey]))),
    [displayedRows, selected, rowKey],
  );

  const handleSelectionChange = useCallback(
    (e: { value: R[] }) => {
      setSelected(
        new Set((e.value as R[]).map((r) => String(r[rowKey]))),
      );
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

  // ── Render column body ───────────────────────────────────
  const colBody = (col: BrowserColumn<R>) => (row: R) => {
    const rawValue = row[col.key];
    return col.render ? col.render(rawValue, row) : String(rawValue ?? '—');
  };

  // ── Density class mapping ────────────────────────────────
  const densityClass = density === 'compact' ? 'p-datatable-sm' : density === 'comfortable' ? 'p-datatable-lg' : '';

  // ── Compute frozen width from pinned columns ─────────────
  const frozenWidth = useMemo(() => {
    if (pinnedCols.length === 0) return undefined;
    const total = pinnedCols.reduce((sum, col) => sum + (typeof col.width === 'number' ? col.width : 150), 0);
    const checkboxWidth = hasCheckboxCol ? 44 : 0;
    return `${total + checkboxWidth}px`;
  }, [pinnedCols, hasCheckboxCol]);

  const hasPinned = pinnedCols.length > 0;

  // ── Determine which columns get the frozen treatment ─────
  // PrimeReact frozen columns must be contiguous children; we render
  // pinned columns first with the frozen flag.
  const pinnedKeys = useMemo(() => new Set(pinnedCols.map((c) => c.key)), [pinnedCols]);

  return (
    <div className="relative flex flex-col flex-1 min-h-0">
      {isStale && <div className="g-stalebar" />}

      {/* Error state */}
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
        value={displayedRows}
        className={`${densityClass}`}
        dataKey={String(rowKey)}
        scrollable
        scrollHeight="flex"
        size={density === 'compact' ? 'small' : density === 'comfortable' ? 'large' : 'normal'}
        showGridlines={false}
        stripedRows={false}
        loading={loading && displayedRows.length === 0}
        emptyMessage={isEmpty ? emptyState : undefined}
        sortField={sortField}
        sortOrder={sortOrder}
        onSort={handleSort}
        sortMode="single"
        selectionMode="multiple"
        selection={selection}
        onSelectionChange={handleSelectionChange}
        resizableColumns
        columnResizeMode="fit"
        onColumnResizeEnd={handleResizeEnd}
        frozenWidth={frozenWidth}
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

        {visibleCols.map((col) => (
          <Column
            key={col.key}
            field={col.key}
            header={col.header}
            body={colBody(col)}
            sortable={col.sortable}
            frozen={pinnedKeys.has(col.key) || undefined}
            alignFrozen={pinnedKeys.has(col.key) ? 'left' : undefined}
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
          />
        )}
      </DataTable>
    </div>
  );
}
