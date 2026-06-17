/**
 * True when every value in `params` is a non-null plain object — i.e. a ParamsMap
 * `{ dsId: { key: val } }` keyed by datasource ID (as opposed to a flat
 * `{ key: val }` payload). Shared by the authenticated and public generation
 * services so both classify incoming params identically.
 */
export function isParamsMap(params: Record<string, unknown>): boolean {
  const values = Object.values(params);
  return values.length > 0 && values.every((v) => v !== null && typeof v === 'object' && !Array.isArray(v));
}
