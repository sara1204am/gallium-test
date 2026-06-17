import type { DataPage, DataParams, FilterCondition, FilterGroup, Row } from './types';

// Adapter between the DataBrowser's `fetchData(DataParams)` contract and a
// generic list fetcher (`createListFetcher`). Serializes sort to `field:dir`,
// advanced filter groups to a base64(JSON) `filter` param, and spreads the
// simple toolbar filters. The matching backend decodes `filter` and translates
// it server-side (see `decodeFilterParam` + `translateFilterGroups`).

export type ListFn<R> = (opts: Record<string, unknown>) => Promise<{
  rows: R[];
  nextCursor?: string;
  total: number;
}>;

/** UTF-8-safe base64 (matches Node `Buffer.from(b64,'base64').toString('utf-8')`). */
function toBase64Utf8(input: string): string {
  const bytes = new TextEncoder().encode(input);
  let binary = '';
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary);
}

export function encodeFilterGroups(groups: FilterGroup[]): string {
  // Strip client-only ids; the server schema only needs operator + conditions.
  const slim = groups.map((g) => ({
    operator: g.operator,
    conditions: g.conditions.map((c) => ({ field: c.field, op: c.op, value: c.value })),
  }));
  return toBase64Utf8(JSON.stringify(slim));
}

/** Convert per-column header filters into filter conditions (single → eq, range → gte/lte). */
function colFiltersToConditions(colFilters?: Record<string, unknown>): FilterCondition[] {
  if (!colFilters) return [];
  const out: FilterCondition[] = [];
  for (const [field, value] of Object.entries(colFilters)) {
    if (value == null || value === '') continue;
    if (typeof value === 'object') {
      const { from, to } = value as { from?: string; to?: string };
      if (from) out.push({ id: `${field}-from`, field, op: 'gte', value: from });
      if (to) out.push({ id: `${field}-to`, field, op: 'lte', value: to });
    } else {
      out.push({ id: field, field, op: 'eq', value: String(value) });
    }
  }
  return out;
}

/**
 * Build a `fetchData` from a list fetcher. `mapOpts` can add/override request
 * params per call (e.g. entity-specific aliases).
 */
export function makeFetchData<R extends Row>(
  listFn: ListFn<R>,
  mapOpts?: (params: DataParams) => Record<string, unknown>,
): (params: DataParams) => Promise<DataPage<R>> {
  return async (params: DataParams): Promise<DataPage<R>> => {
    // Fold advanced filter groups + per-column filters into one server filter param.
    const groups: FilterGroup[] = [...(params.filterGroups ?? [])];
    const colConds = colFiltersToConditions(params.colFilters);
    if (colConds.length > 0) groups.push({ id: '__col', operator: 'AND', conditions: colConds });
    const opts: Record<string, unknown> = {
      cursor: params.cursor,
      limit: params.limit,
      sort: params.sort ? `${params.sort.field}:${params.sort.dir}` : undefined,
      search: params.search,
      filter: groups.length > 0 ? encodeFilterGroups(groups) : undefined,
      ...params.filters,
      ...(mapOpts ? mapOpts(params) : {}),
    };
    const result = await listFn(opts);
    return { rows: result.rows, nextCursor: result.nextCursor, total: result.total };
  };
}
