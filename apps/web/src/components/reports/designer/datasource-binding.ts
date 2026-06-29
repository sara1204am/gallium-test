import type { CanvasElement, Datasource } from '@ga10/shared';

export const FIRST_DS_ALIAS = '__ds__';

/**
 * The datasourceId an element should be normalized to so the binding persists
 * through save/publish (the renderers require an explicit `props.datasourceId`),
 * or `null` when the element is already fine / should not be touched:
 *   1. The AI layout placeholder `__ds__` → the first real datasource id.
 *   2. An unbound data element (table/pivot/chart, or anything with a field `binding`
 *      or a `formula`) → the sole datasource when there is exactly one. The
 *      PropertiesPanel shows that single datasource as a read-only badge but never
 *      wrote it to props, so save/publish dropped the link and the element rendered
 *      empty. A formula aggregates over the datasource's rows, so it needs the id
 *      just as much as a field binding does.
 */
export function normalizedDatasourceId(el: CanvasElement, datasources: Datasource[]): string | null {
  const first = datasources[0];
  if (!first) return null;
  const dsId = el.props?.['datasourceId'] as string | undefined;
  if (dsId === FIRST_DS_ALIAS) return first.id;
  const needsDatasource = el.type === 'table' || el.type === 'pivot' || el.type === 'chart' || !!el.binding || !!el.formula;
  if (!dsId && datasources.length === 1 && needsDatasource) return first.id;
  return null;
}
