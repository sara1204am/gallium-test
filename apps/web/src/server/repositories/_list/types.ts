// Shared types for the generic Entity List Toolkit (cursor pagination + typed
// filter-group translation). Kept independent of the client `DataBrowser` types
// so the server layer never imports from `components/*` (client code).

export type SortDir = 'asc' | 'desc';

/** Filter operators, mirrors the client `FilterOp` union. */
export type FilterOp =
  | 'eq'
  | 'neq'
  | 'contains'
  | 'not_contains'
  | 'gt'
  | 'gte'
  | 'lt'
  | 'lte';

export interface FilterConditionDto {
  field: string;
  op: FilterOp;
  value: string;
}

export interface FilterGroupDto {
  operator: 'AND' | 'OR';
  conditions: FilterConditionDto[];
}

/** Logical data type that drives how a filter condition is coerced + translated. */
export type FilterFieldType =
  | 'text'
  | 'number'
  | 'date'
  | 'select'
  | 'boolean'
  | 'array';

/**
 * Per-field filter config. `relation` lets a column filter a one-hop relation
 * (e.g. `office.name`): `{ path: 'office', field: 'name' }`.
 */
export interface FilterFieldDef {
  type: FilterFieldType;
  relation?: { path: string; field: string };
}

export type FilterFieldConfig = Record<string, FilterFieldDef>;

/**
 * Per-field sort config. Scalars need no entry beyond presence (the key is the
 * Prisma column). `relation` sorts by a one-hop relation field; `isDate` makes
 * the keyset cursor decode the stored value back to a `Date`.
 */
export interface SortFieldDef {
  relation?: { path: string; field: string };
  isDate?: boolean;
}

export type SortFieldConfig = Record<string, SortFieldDef>;

export interface ListResult<T> {
  rows: T[];
  nextCursor?: string;
  total: number;
}
