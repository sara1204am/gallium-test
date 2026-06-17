import { describe, it, expect } from 'vitest';
import { cellValueFor, applyCalcColumns } from './calc-eval';

describe('applyCalcColumns', () => {
  it('computes calc columns into each row, keyed by the column key', () => {
    const rows = [{ precio: 100, costo: 60 }, { precio: 45, costo: 28 }];
    const cols = [
      { key: 'precio', label: 'Precio' },
      { key: '_calc_1', label: 'Utilidad', expression: '{{precio}}-{{costo}}' },
    ];
    const out = applyCalcColumns(rows, cols);
    expect(out[0]!['_calc_1']).toBe(40);
    expect(out[1]!['_calc_1']).toBe(17);
    expect(out[0]!['precio']).toBe(100); // base fields preserved
  });

  it('returns rows unchanged when there are no calc columns', () => {
    const rows = [{ a: 1 }];
    expect(applyCalcColumns(rows, [{ key: 'a', label: 'A' } as never])).toBe(rows);
  });

  it('yields null for an invalid calc expression instead of throwing', () => {
    const out = applyCalcColumns([{ a: 1 }], [{ key: 'c', expression: '{{a}} +' }]);
    expect(out[0]!['c']).toBeNull();
  });
});

describe('cellValueFor', () => {
  it('evaluates the expression when present, else reads the field', () => {
    expect(cellValueFor({ a: 2, b: 3 }, '_x', '{{a}}+{{b}}')).toBe(5);
    expect(cellValueFor({ a: 2 }, 'a')).toBe(2);
  });
});
