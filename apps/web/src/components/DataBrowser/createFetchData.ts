import type { DataPage, DataParams, FilterGroup, Row } from './types';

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

/**
 * Build a `fetchData` from a list fetcher. `mapOpts` can add/override request
 * params per call (e.g. entity-specific aliases).
 */
export function makeFetchData<R extends Row>(
  listFn: ListFn<R>,
  mapOpts?: (params: DataParams) => Record<string, unknown>,
): (params: DataParams) => Promise<DataPage<R>> {
  return async (params: DataParams): Promise<DataPage<R>> => {
    const opts: Record<string, unknown> = {
      cursor: params.cursor,
      limit: params.limit,
      sort: params.sort ? `${params.sort.field}:${params.sort.dir}` : undefined,
      search: params.search,
      filter: params.filterGroups && params.filterGroups.length > 0 ? encodeFilterGroups(params.filterGroups) : undefined,
      ...params.filters,
      ...(mapOpts ? mapOpts(params) : {}),
    };
    const result = await listFn(opts);
    return { rows: result.rows, nextCursor: result.nextCursor, total: result.total };
  };
}
