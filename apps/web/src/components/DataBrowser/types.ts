import type { CSSProperties, ReactNode } from 'react';

export type ViewMode = 'table' | 'card' | 'kanban';
export type RowDensity = 'compact' | 'normal' | 'comfortable';
/** Auto-refresh interval (Spec B AR1). */
export type AutoRefresh = 'off' | '1m' | '5m' | '15m';
export type FilterOp = 'eq' | 'neq' | 'contains' | 'not_contains' | 'gt' | 'gte' | 'lt' | 'lte';

export interface ColumnDef<R = Row> {
  key: string;
  header: string;
  render?: (value: unknown, row: R) => ReactNode;
  sortable?: boolean;
  /** When set, column is available to the unified FilterBuilder. */
  filterable?: boolean;
  filterType?: 'text' | 'select' | 'number' | 'date-range' | 'boolean';
  filterOptions?: { label: string; value: string }[];
  /**
   * Plain-text/number accessor used by CSV/XLSX/PDF export when the column has a
   * React `render` (which cannot be serialized). Falls back to the raw cell value.
   */
  exportValue?: (row: R) => string | number;
  width?: number | string;
  minWidth?: number;
  maxWidth?: number;
  resizable?: boolean;
  hidden?: boolean;
  /** Pin this column to the left edge */
  pinned?: 'left' | false;
  /** Enable inline editing for this column */
  editable?: boolean;
  editType?: 'text' | 'select' | 'number';
  editOptions?: { label: string; value: string }[];
  /** Prevent row-level click/keyboard handlers from firing inside this cell. */
  disableCellEvents?: boolean;
}

/** Alias used in _browser-schema.ts files */
export type BrowserColumn<R = Row> = ColumnDef<R>;

/** Filter definition for _browser-schema.ts */
export interface BrowserFilter {
  key: string;
  label: string;
  type: 'text' | 'select' | 'number' | 'date-range';
  options?: { label: string; value: string }[];
}

export interface FilterCondition {
  id: string;
  field: string;
  op: FilterOp;
  value: string;
}

export interface FilterGroup {
  id: string;
  operator: 'AND' | 'OR';
  conditions: FilterCondition[];
}

export interface EmptyStateCta {
  label: string;
  href: string;
  /** When provided, invoked instead of navigating to `href` (e.g. open a modal). */
  onClick?: () => void;
}

export interface RowAction<R = Row> {
  label: string;
  onClick: (row: R) => void | Promise<void>;
  danger?: boolean;
  disabled?: (row: R) => boolean;
  /** Return true to hide the action entirely (e.g. based on permissions) */
  hidden?: (row: R) => boolean;
}

export interface BulkAction {
  label: string;
  onClick: (selectedIds: string[]) => void | Promise<void>;
  danger?: boolean;
  /** Optional leading icon (friendly name resolved by the `.g-*` Icon set). */
  icon?: string;
  /**
   * When set, clicking the action opens a `.g-*` ConfirmDialog before `onClick`
   * runs. Labels are already translated by the caller.
   */
  confirm?: { title: string; message: string; confirmLabel: string; cancelLabel: string };
}

export interface DataParams {
  cursor?: string;
  limit: number;
  sort?: { field: string; dir: 'asc' | 'desc' };
  filters: Record<string, unknown>;
  search?: string;
  /**
   * Advanced FilterBuilder groups. Forwarded to `fetchData` so consumers that
   * support server-side filtering can translate them to a backend query. When a
   * consumer handles these server-side it should set `serverFilter` on the
   * DataBrowser so the client-side row derivation is bypassed (no double-filter).
   */
  filterGroups?: FilterGroup[];
  /**
   * Per-column header filters (key → value or {from,to} range). Forwarded only
   * for `serverFilter` consumers; `makeFetchData` folds them into the same
   * server-side filter as `filterGroups`.
   */
  colFilters?: Record<string, unknown>;
}

export interface DataPage<R = Row> {
  rows: R[];
  nextCursor?: string;
  /** Total count if the backend provides it (optional — used for display only) */
  total?: number;
}

export interface QuickFilterPreset {
  id: string;
  label: string;
  filters?: Record<string, unknown>;
  filterGroups?: FilterGroup[];
}

export interface FilterSuggestion {
  id: string;
  label: string;
  groups: FilterGroup[];
}

export interface RowHighlightRule<R = Row> {
  id: string;
  label?: string;
  className?: string;
  style?: CSSProperties;
  predicate: (row: R) => boolean;
}

export interface SummaryConfig<R = Row> {
  label?: string;
  columns?: Record<string, (rows: R[]) => ReactNode>;
}

export interface SavedView {
  id: string;
  name: string;
  filters: Record<string, unknown>;
  sort?: { field: string; dir: 'asc' | 'desc' };
  hiddenColumns: string[];
  createdAt: number;
}

// biome-ignore lint/suspicious/noExplicitAny: DataBrowser rows are generic domain objects
export type Row = Record<string, any>;

export interface UndoEntry {
  id: string;
  label: string;
  undo: () => void | Promise<void>;
  expiresAt: number;
}
