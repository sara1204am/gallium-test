import type { ReactNode } from 'react';

export type ViewMode = 'table' | 'card' | 'kanban';

export interface ColumnDef<R = Row> {
  key: string;
  header: string;
  render?: (value: unknown, row: R) => ReactNode;
  sortable?: boolean;
  /** When set, column shows a filter control in FilterBar */
  filterable?: boolean;
  filterType?: 'text' | 'select' | 'date-range';
  filterOptions?: { label: string; value: string }[];
  width?: number | string;
  hidden?: boolean;
  /** Pin this column to the left edge */
  pinned?: 'left' | false;
  /** Enable inline editing for this column */
  editable?: boolean;
  editType?: 'text' | 'select' | 'number';
  editOptions?: { label: string; value: string }[];
}

/** Alias used in _browser-schema.ts files */
export type BrowserColumn<R = Row> = ColumnDef<R>;

/** Filter definition for _browser-schema.ts */
export interface BrowserFilter {
  key: string;
  label: string;
  type: 'text' | 'select' | 'date-range';
  options?: { label: string; value: string }[];
}

export interface FilterCondition {
  id: string;
  field: string;
  op: 'eq' | 'neq' | 'contains' | 'not_contains' | 'gt' | 'lt';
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
}

export interface DataParams {
  cursor?: string;
  limit: number;
  sort?: { field: string; dir: 'asc' | 'desc' };
  filters: Record<string, unknown>;
  search?: string;
}

export interface DataPage<R = Row> {
  rows: R[];
  nextCursor?: string;
  /** Total count if the backend provides it (optional — used for display only) */
  total?: number;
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
