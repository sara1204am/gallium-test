// Shared pivot / cross-tab model (#11): turns flat rows into a matrix —
// distinct row-dimension values down the side, distinct column-dimension values
// across the top, and an aggregated value in each cell. Optional row/column
// totals + grand total. Pure and deterministic, so ALL FOUR renderers (designer,
// @react-pdf, HTML/Puppeteer, DOCX) produce the exact same matrix.

import { aggregateNumbers, type AggFn } from './table-row-model';

export interface BuildPivotModelOptions {
  /** Dimension whose distinct values become the matrix rows. */
  rowField: string;
  /** Dimension whose distinct values become the matrix columns. */
  colField: string;
  /** Numeric field aggregated into each cell. */
  valueField: string;
  /** Aggregation applied per cell / total (defaults to 'sum'). */
  agg?: AggFn;
  /** Add a trailing total column (per row). */
  rowTotals?: boolean;
  /** Add a trailing total row (per column). */
  colTotals?: boolean;
  /** How to read a field off a row (defaults to `row[field]`). */
  valueGetter?: (row: Record<string, unknown>, field: string) => unknown;
}

export interface PivotModel {
  /** Distinct row-dimension values, first-seen order. */
  rowKeys: string[];
  /** Distinct column-dimension values, first-seen order. */
  colKeys: string[];
  /** cells[rowIndex][colIndex] — aggregated value, or null for an empty cell. */
  cells: (number | null)[][];
  /** Per-row totals (null when not requested). */
  rowTotals: (number | null)[] | null;
  /** Per-column totals (null when not requested). */
  colTotals: (number | null)[] | null;
  /** Grand total over all values (null unless a total axis was requested). */
  grandTotal: number | null;
}

/** Build a pivot matrix from flat rows. Pure — no I/O, no formatting. */
export function buildPivotModel(
  rows: Record<string, unknown>[],
  opts: BuildPivotModelOptions,
): PivotModel {
  const get = opts.valueGetter ?? ((r: Record<string, unknown>, f: string) => r[f]);
  const agg: AggFn = opts.agg ?? 'sum';

  const rowKeys: string[] = [];
  const colKeys: string[] = [];
  const rowSeen = new Set<string>();
  const colSeen = new Set<string>();
  // bucket: rowKey → colKey → list of numeric values.
  const bucket = new Map<string, Map<string, number[]>>();

  for (const row of rows) {
    const rk = String(get(row, opts.rowField) ?? '');
    const ck = String(get(row, opts.colField) ?? '');
    const v = Number(get(row, opts.valueField));
    if (!rowSeen.has(rk)) { rowSeen.add(rk); rowKeys.push(rk); }
    if (!colSeen.has(ck)) { colSeen.add(ck); colKeys.push(ck); }
    let rmap = bucket.get(rk);
    if (!rmap) { rmap = new Map(); bucket.set(rk, rmap); }
    let list = rmap.get(ck);
    if (!list) { list = []; rmap.set(ck, list); }
    if (Number.isFinite(v)) list.push(v);
  }

  const cellAgg = (nums: number[]): number | null => {
    // Empty cell: 0 for 'count', blank (null) otherwise.
    if (nums.length === 0) return agg === 'count' ? 0 : null;
    return aggregateNumbers(agg, nums, nums.length);
  };

  const cells = rowKeys.map((rk) =>
    colKeys.map((ck) => cellAgg(bucket.get(rk)?.get(ck) ?? [])),
  );

  const numsForRow = (rk: string): number[] => {
    const rmap = bucket.get(rk);
    if (!rmap) return [];
    const nums: number[] = [];
    for (const ck of colKeys) {
      const l = rmap.get(ck);
      if (l) nums.push(...l);
    }
    return nums;
  };
  const numsForCol = (ck: string): number[] => {
    const nums: number[] = [];
    for (const rk of rowKeys) {
      const l = bucket.get(rk)?.get(ck);
      if (l) nums.push(...l);
    }
    return nums;
  };

  const rowTotals = opts.rowTotals
    ? rowKeys.map((rk) => aggregateNumbers(agg, numsForRow(rk), numsForRow(rk).length))
    : null;
  const colTotals = opts.colTotals
    ? colKeys.map((ck) => aggregateNumbers(agg, numsForCol(ck), numsForCol(ck).length))
    : null;

  let grandTotal: number | null = null;
  if (opts.rowTotals || opts.colTotals) {
    const all: number[] = [];
    for (const rk of rowKeys) all.push(...numsForRow(rk));
    grandTotal = aggregateNumbers(agg, all, all.length);
  }

  return { rowKeys, colKeys, cells, rowTotals, colTotals, grandTotal };
}
