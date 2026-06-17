// Shared table row model (#8): turns flat data rows + grouping/aggregation options
// into a single ordered list of typed rows — group headers, data rows, per-group
// subtotals and a grand total. ALL FOUR table renderers (designer, @react-pdf,
// HTML/Puppeteer, DOCX) consume this so grouping/subtotals never diverge between
// the preview and the exported document.
//
// Backward-compatible by construction: with no `groupBy`/`subtotals`/`grandTotal`
// it returns exactly one 'data' row per input row, i.e. today's behavior.

export type TableRowKind = 'group-header' | 'data' | 'subtotal' | 'grand-total';

export type AggFn = 'sum' | 'avg' | 'count' | 'min' | 'max';

export interface TableAggregation {
  field: string;
  fn: AggFn;
}

export interface TableModelRow {
  kind: TableRowKind;
  /** For 'data': the source row. For subtotal/grand-total: a synthetic row with
   *  aggregated values keyed by field. For 'group-header': `{ [groupBy]: value }`. */
  row: Record<string, unknown>;
  /** The group's value — only set on 'group-header' rows. */
  groupValue?: unknown;
}

export interface BuildTableRowModelOptions {
  /** Field to group rows by (preserving first-seen order). */
  groupBy?: string;
  /** Aggregations computed for subtotal / grand-total rows. */
  aggregations?: TableAggregation[];
  /** Emit a subtotal row after each group (requires `groupBy` + `aggregations`). */
  subtotals?: boolean;
  /** Emit a grand-total row at the end (requires `aggregations`). */
  grandTotal?: boolean;
  /** How to read a field off a row (defaults to `row[field]`). Renderers pass
   *  `cellValueFor` so expression columns aggregate correctly. */
  valueGetter?: (row: Record<string, unknown>, field: string) => unknown;
}

/** Apply an aggregation function to a list of numbers (+ a count for 'count').
 *  Shared by the table row model (#8) and the pivot model (#11). */
export function aggregateNumbers(fn: AggFn, nums: number[], count: number): number | null {
  switch (fn) {
    case 'count':
      return count;
    case 'sum':
      return nums.reduce((s, n) => s + n, 0);
    case 'avg':
      return nums.length ? nums.reduce((s, n) => s + n, 0) / nums.length : 0;
    case 'min':
      return nums.length ? Math.min(...nums) : null;
    case 'max':
      return nums.length ? Math.max(...nums) : null;
    default:
      return null;
  }
}

/** Compute each aggregation over `rows`, returning a synthetic row keyed by field. */
export function aggregateRows(
  rows: Record<string, unknown>[],
  aggs: TableAggregation[],
  get: (row: Record<string, unknown>, field: string) => unknown,
): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const a of aggs) {
    const nums = rows
      .map((r) => Number(get(r, a.field)))
      .filter((n) => Number.isFinite(n));
    out[a.field] = aggregateNumbers(a.fn, nums, rows.length);
  }
  return out;
}

/** Build the ordered, typed row list for a table. Pure — no I/O, no formatting. */
export function buildTableRowModel(
  rows: Record<string, unknown>[],
  opts: BuildTableRowModelOptions = {},
): TableModelRow[] {
  const get = opts.valueGetter ?? ((r: Record<string, unknown>, f: string) => r[f]);
  const aggs = opts.aggregations ?? [];
  const out: TableModelRow[] = [];

  if (!opts.groupBy) {
    for (const r of rows) out.push({ kind: 'data', row: r });
    if (opts.grandTotal && rows.length > 0 && aggs.length > 0) {
      out.push({ kind: 'grand-total', row: aggregateRows(rows, aggs, get) });
    }
    return out;
  }

  const groupBy = opts.groupBy;
  const order: string[] = [];
  const map = new Map<string, Record<string, unknown>[]>();
  for (const r of rows) {
    const k = String(get(r, groupBy) ?? '');
    let bucket = map.get(k);
    if (!bucket) {
      bucket = [];
      map.set(k, bucket);
      order.push(k);
    }
    bucket.push(r);
  }

  for (const k of order) {
    const groupRows = map.get(k) ?? [];
    out.push({ kind: 'group-header', row: { [groupBy]: k }, groupValue: k });
    for (const r of groupRows) out.push({ kind: 'data', row: r });
    if (opts.subtotals && aggs.length > 0) {
      out.push({ kind: 'subtotal', row: aggregateRows(groupRows, aggs, get) });
    }
  }

  if (opts.grandTotal && rows.length > 0 && aggs.length > 0) {
    out.push({ kind: 'grand-total', row: aggregateRows(rows, aggs, get) });
  }

  return out;
}
