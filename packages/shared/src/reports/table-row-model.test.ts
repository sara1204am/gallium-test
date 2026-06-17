import { describe, it, expect } from 'vitest';
import { buildTableRowModel, aggregateRows, type TableModelRow } from './table-row-model';

const ROWS = [
  { region: 'North', product: 'A', amount: 10 },
  { region: 'North', product: 'B', amount: 20 },
  { region: 'South', product: 'C', amount: 5 },
];

const kinds = (m: TableModelRow[]) => m.map((r) => r.kind);

describe('buildTableRowModel — backward compatibility', () => {
  it('returns one data row per input when no options are given', () => {
    const m = buildTableRowModel(ROWS);
    expect(kinds(m)).toEqual(['data', 'data', 'data']);
    expect(m[0]!.row).toBe(ROWS[0]);
  });

  it('emits a grand-total row when requested', () => {
    const m = buildTableRowModel(ROWS, { aggregations: [{ field: 'amount', fn: 'sum' }], grandTotal: true });
    expect(kinds(m)).toEqual(['data', 'data', 'data', 'grand-total']);
    expect(m[3]!.row.amount).toBe(35);
  });

  it('does not emit a grand total for empty rows', () => {
    const m = buildTableRowModel([], { aggregations: [{ field: 'amount', fn: 'sum' }], grandTotal: true });
    expect(m).toHaveLength(0);
  });
});

describe('buildTableRowModel — grouping', () => {
  it('emits a group header before each group preserving first-seen order', () => {
    const m = buildTableRowModel(ROWS, { groupBy: 'region' });
    expect(kinds(m)).toEqual(['group-header', 'data', 'data', 'group-header', 'data']);
    expect(m[0]).toMatchObject({ kind: 'group-header', groupValue: 'North' });
    expect(m[3]).toMatchObject({ kind: 'group-header', groupValue: 'South' });
  });

  it('emits per-group subtotals and a grand total', () => {
    const m = buildTableRowModel(ROWS, {
      groupBy: 'region',
      aggregations: [{ field: 'amount', fn: 'sum' }],
      subtotals: true,
      grandTotal: true,
    });
    expect(kinds(m)).toEqual([
      'group-header', 'data', 'data', 'subtotal',
      'group-header', 'data', 'subtotal',
      'grand-total',
    ]);
    expect(m[3]!.row.amount).toBe(30); // North subtotal
    expect(m[6]!.row.amount).toBe(5);  // South subtotal
    expect(m[7]!.row.amount).toBe(35); // grand total
  });

  it('skips subtotals when no aggregations are configured', () => {
    const m = buildTableRowModel(ROWS, { groupBy: 'region', subtotals: true });
    expect(kinds(m)).toEqual(['group-header', 'data', 'data', 'group-header', 'data']);
  });
});

describe('aggregateRows — functions', () => {
  const get = (r: Record<string, unknown>, f: string) => r[f];
  it('computes sum / avg / count / min / max', () => {
    expect(aggregateRows(ROWS, [{ field: 'amount', fn: 'sum' }], get).amount).toBe(35);
    expect(aggregateRows(ROWS, [{ field: 'amount', fn: 'avg' }], get).amount).toBeCloseTo(35 / 3);
    expect(aggregateRows(ROWS, [{ field: 'amount', fn: 'count' }], get).amount).toBe(3);
    expect(aggregateRows(ROWS, [{ field: 'amount', fn: 'min' }], get).amount).toBe(5);
    expect(aggregateRows(ROWS, [{ field: 'amount', fn: 'max' }], get).amount).toBe(20);
  });

  it('ignores non-numeric values', () => {
    const rows = [{ v: 10 }, { v: 'x' }, { v: 5 }];
    expect(aggregateRows(rows, [{ field: 'v', fn: 'sum' }], get).v).toBe(15);
  });

  it('honors a custom valueGetter (expression columns)', () => {
    const m = buildTableRowModel(ROWS, {
      aggregations: [{ field: 'amount', fn: 'sum' }],
      grandTotal: true,
      valueGetter: (r, f) => (f === 'amount' ? Number(r[f]) * 2 : r[f]),
    });
    expect(m.at(-1)!.row.amount).toBe(70);
  });
});
