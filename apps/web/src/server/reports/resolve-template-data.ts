import { applyCalcColumns, type Datasource } from '@ga10/shared';
import { resolveDatasource, type SystemVars } from './datasource-resolver';

/** True when every value in `params` is a non-null plain object — i.e. a ParamsMap keyed by datasource ID. */
function isParamsMap(params: Record<string, unknown>): boolean {
  const values = Object.values(params);
  return values.length > 0 && values.every((v) => v !== null && typeof v === 'object' && !Array.isArray(v));
}

/** Slice the params for one datasource. Accepts both flat `{ key: val }` and a ParamsMap `{ dsId: { key: val } }`. */
export function getParamsForDs(params: Record<string, unknown>, dsId: string): Record<string, unknown> {
  if (isParamsMap(params)) return (params[dsId] as Record<string, unknown>) ?? {};
  return params;
}

// Resolve every datasource of a template into real rows, enforcing row-level
// security via `userId`. This is the SINGLE place report data is resolved — used
// by on-demand generation (/api/reports/generate), scheduled subscriptions and
// broadcasting, so all three produce identical, real (not param-echoed) data.
export async function resolveTemplateData(
  datasources: Datasource[],
  params: Record<string, unknown>,
  userId: string,
  sys: SystemVars = {},
): Promise<Record<string, unknown[]>> {
  const resolvedData: Record<string, unknown[]> = {};
  for (const ds of datasources) {
    const rows = await resolveDatasource(ds, getParamsForDs(params, ds.id), userId, sys);
    // Compute the datasource's calculated columns into each row so table cells,
    // charts and bindings that reference a `_calc_*` field resolve at render time.
    resolvedData[ds.id] = applyCalcColumns(rows as Record<string, unknown>[], ds.columns);
  }
  // Alias __ds__ → first datasource so AI-generated canvases work before the
  // designer saves resolved IDs (mirrors the generate route).
  const first = datasources[0];
  if (first) {
    const firstRows = resolvedData[first.id];
    if (firstRows) resolvedData.__ds__ = firstRows;
  }
  return resolvedData;
}
