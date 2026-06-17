import { describe, it, expect } from 'vitest';
import { buildPivotModel } from './pivot-model';

const ROWS = [
  { region: 'North', quarter: 'Q1', amount: 10 },
  { region: 'North', quarter: 'Q2', amount: 20 },
  { region: 'South', quarter: 'Q1', amount: 5 },
  { region: 'North', quarter: 'Q1', amount: 7 },
];

describe('buildPivotModel', () => {
  it('builds a matrix with distinct row/col keys in first-seen order', () => {
    const m = buildPivotModel(ROWS, { rowField: 'region', colField: 'quarter', valueField: 'amount' });
    expect(m.rowKeys).toEqual(['North', 'South']);
    expect(m.colKeys).toEqual(['Q1', 'Q2']);
  });

  it('sums values into each cell (North/Q1 = 10 + 7 = 17)', () => {
    const m = buildPivotModel(ROWS, { rowField: 'region', colField: 'quarter', valueField: 'amount' });
    // North row: Q1=17, Q2=20
    expect(m.cells[0]).toEqual([17, 20]);
    // South row: Q1=5, Q2=empty → null
    expect(m.cells[1]).toEqual([5, null]);
  });

  it('uses 0 for empty cells when aggregating with count', () => {
    const m = buildPivotModel(ROWS, { rowField: 'region', colField: 'quarter', valueField: 'amount', agg: 'count' });
    expect(m.cells[0]).toEqual([2, 1]); // North: Q1 has 2 rows, Q2 has 1
    expect(m.cells[1]).toEqual([1, 0]); // South: Q1 has 1 row, Q2 has 0
  });

  it('computes row/column totals and a grand total when requested', () => {
    const m = buildPivotModel(ROWS, {
      rowField: 'region', colField: 'quarter', valueField: 'amount',
      rowTotals: true, colTotals: true,
    });
    expect(m.rowTotals).toEqual([37, 5]);   // North 17+20, South 5
    expect(m.colTotals).toEqual([22, 20]);  // Q1 17+5, Q2 20
    expect(m.grandTotal).toBe(42);
  });

  it('returns null totals when not requested', () => {
    const m = buildPivotModel(ROWS, { rowField: 'region', colField: 'quarter', valueField: 'amount' });
    expect(m.rowTotals).toBeNull();
    expect(m.colTotals).toBeNull();
    expect(m.grandTotal).toBeNull();
  });

  it('supports avg aggregation', () => {
    const m = buildPivotModel(ROWS, { rowField: 'region', colField: 'quarter', valueField: 'amount', agg: 'avg' });
    // North/Q1 avg of [10,7] = 8.5
    expect(m.cells[0]![0]).toBeCloseTo(8.5);
  });

  it('honors a custom valueGetter', () => {
    const m = buildPivotModel(ROWS, {
      rowField: 'region', colField: 'quarter', valueField: 'amount',
      valueGetter: (r, f) => (f === 'amount' ? Number(r[f]) * 10 : r[f]),
    });
    expect(m.cells[0]![0]).toBe(170); // (10+7)*10
  });
});
