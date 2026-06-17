// Proportional table column widths computed from REAL sample data (brief: "inject
// sampleData to calculate proportional column widths"). Each column's weight is
// the max rendered text length across the header and a sample of rows; weights are
// normalized to the available table width with sensible min/max clamps so a long
// column gets more room and a short one (e.g. a status flag) does not waste space.

export interface ColumnWidthInput {
  field: string;
  header: string;
  format?: 'text' | 'number' | 'currency' | 'date';
}

const MIN_COL = 40;       // pt — never narrower than this
const MAX_COL_RATIO = 0.5; // a single column may take at most 50% of the table

/** Rough rendered length of a value for a given format. */
function renderedLength(value: unknown, format?: string): number {
  if (value == null) return 1;
  if (format === 'currency') return `$${Number(value).toFixed(2)}`.length;
  if (format === 'date') {
    const d = new Date(String(value));
    return Number.isNaN(d.getTime()) ? String(value).length : 10; // YYYY-MM-DD-ish
  }
  if (format === 'number') return String(Number(value)).length;
  return String(value).length;
}

/**
 * Compute pt widths for `columns` that sum to `totalWidth`, proportional to the
 * max content length seen in `sampleData` (capped to `sampleLimit` rows) and the
 * header. Returns one width per column, in order.
 */
export function computeColumnWidths(
  columns: ColumnWidthInput[],
  sampleData: Record<string, unknown>[] | undefined,
  totalWidth: number,
  sampleLimit = 30,
): number[] {
  if (columns.length === 0) return [];

  const rows = (sampleData ?? []).slice(0, sampleLimit);
  // Weight = max(header length, max sample-value length), floored so no weight is 0.
  const weights = columns.map((c) => {
    let max = c.header.length;
    for (const row of rows) max = Math.max(max, renderedLength(row[c.field], c.format));
    return Math.max(3, max);
  });

  const totalWeight = weights.reduce((a, b) => a + b, 0);
  const maxCol = Math.max(MIN_COL, totalWidth * MAX_COL_RATIO);

  // First pass: proportional, clamped to [MIN_COL, maxCol].
  let widths = weights.map((w) => Math.min(maxCol, Math.max(MIN_COL, (w / totalWeight) * totalWidth)));

  // Re-normalize so the clamped widths sum exactly to totalWidth (distribute the
  // delta proportionally over the un-clamped columns).
  const sum = widths.reduce((a, b) => a + b, 0);
  if (sum !== totalWidth && sum > 0) {
    const scale = totalWidth / sum;
    widths = widths.map((w) => Math.max(MIN_COL, w * scale));
  }
  // Round to whole pt, then fix any rounding drift on the last column.
  const rounded = widths.map((w) => Math.round(w));
  const drift = totalWidth - rounded.reduce((a, b) => a + b, 0);
  if (rounded.length > 0) rounded[rounded.length - 1] = Math.max(MIN_COL, rounded[rounded.length - 1]! + drift);
  return rounded;
}
