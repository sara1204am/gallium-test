import { describe, it, expect } from 'vitest';
import type { CanvasElement, Datasource } from '@ga10/shared';
import { normalizedDatasourceId, FIRST_DS_ALIAS } from './datasource-binding';

const ds = (id: string): Datasource => ({ id, type: 'internal', queryKey: 'q' } as Datasource);
function el(type: string, props: Record<string, unknown> = {}, binding?: string): CanvasElement {
  return { id: 'e1', type: type as CanvasElement['type'], x: 0, y: 0, w: 10, h: 10, locked: false, visible: true, props, ...(binding ? { binding } : {}) };
}

describe('normalizedDatasourceId', () => {
  const one = [ds('real-1')];
  const two = [ds('real-1'), ds('real-2')];

  it('resolves the __ds__ placeholder to the first datasource id', () => {
    expect(normalizedDatasourceId(el('table', { datasourceId: FIRST_DS_ALIAS }), two)).toBe('real-1');
  });

  it('binds an unbound table/chart/pivot to the sole datasource (the bug: badge shown but never persisted)', () => {
    expect(normalizedDatasourceId(el('table'), one)).toBe('real-1');
    expect(normalizedDatasourceId(el('chart'), one)).toBe('real-1');
    expect(normalizedDatasourceId(el('pivot'), one)).toBe('real-1');
  });

  it('binds an unbound element that has a field binding to the sole datasource', () => {
    expect(normalizedDatasourceId(el('text', {}, 'nombre'), one)).toBe('real-1');
  });

  it('binds an unbound element that has only a formula to the sole datasource (aggregates need rows)', () => {
    expect(normalizedDatasourceId({ ...el('text'), formula: 'AVG(ds.saldo)' }, one)).toBe('real-1');
  });

  it('leaves a table that already has a datasource untouched', () => {
    expect(normalizedDatasourceId(el('table', { datasourceId: 'real-1' }), one)).toBeNull();
  });

  it('does NOT auto-bind when there is more than one datasource (user must choose)', () => {
    expect(normalizedDatasourceId(el('table'), two)).toBeNull();
  });

  it('does NOT bind plain elements with no binding (text/shape) even with a sole datasource', () => {
    expect(normalizedDatasourceId(el('text'), one)).toBeNull();
    expect(normalizedDatasourceId(el('shape'), one)).toBeNull();
  });

  it('returns null when there are no datasources', () => {
    expect(normalizedDatasourceId(el('table'), [])).toBeNull();
    expect(normalizedDatasourceId(el('table', { datasourceId: FIRST_DS_ALIAS }), [])).toBeNull();
  });
});
