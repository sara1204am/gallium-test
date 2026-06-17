// Deterministic chart-type selection (the "strict heuristic rules"). The AI may
// suggest a chart type, but the engine validates/overrides it from the actual
// data shape so the result is reliable regardless of the model's choice.

export type ChartType = 'bar' | 'line' | 'pie' | 'doughnut' | 'scatter';
export type ColumnKind = 'text' | 'number' | 'date' | 'currency' | 'boolean';

export interface ChartHeuristicInput {
  xField: string;
  yField: string;
  /** Resolve a field's logical type (from the wizard columns). */
  getType: (field: string) => ColumnKind | undefined;
  /** A sample of real rows (used for distinct-count of the x axis). */
  sampleData?: Record<string, unknown>[];
}

function distinctCount(rows: Record<string, unknown>[] | undefined, field: string): number {
  if (!rows?.length) return 0;
  const seen = new Set<string>();
  for (const r of rows) seen.add(String(r[field] ?? ''));
  return seen.size;
}

const NUMERIC: ReadonlySet<ColumnKind> = new Set<ColumnKind>(['number', 'currency']);

/**
 * Pick the most appropriate chart type from the data shape (brief heuristics):
 *   - time series (x is a date) → line
 *   - both axes numeric → scatter
 *   - categorical x + numeric y, few categories (≤6) → pie
 *   - categorical x + numeric y, many categories → bar
 *   - fallback → bar
 */
export function pickChartType(input: ChartHeuristicInput): ChartType {
  const xType = input.getType(input.xField);
  const yType = input.getType(input.yField);

  if (xType === 'date') return 'line';
  if (xType && yType && NUMERIC.has(xType) && NUMERIC.has(yType)) return 'scatter';

  const xIsCategorical = xType === 'text' || xType === 'boolean';
  const yIsNumeric = !yType || NUMERIC.has(yType); // unknown y treated as numeric value
  if (xIsCategorical && yIsNumeric) {
    const n = distinctCount(input.sampleData, input.xField);
    if (n > 0 && n <= 6) return 'pie';
    return 'bar';
  }

  return 'bar';
}

/**
 * Reconcile an AI-suggested chart type with the data-driven choice. The heuristic
 * wins on the categories that matter (time series, numeric-vs-numeric); otherwise
 * the AI's suggestion is honored if it isn't obviously wrong.
 */
export function resolveChartType(suggested: ChartType, input: ChartHeuristicInput): ChartType {
  const heuristic = pickChartType(input);
  const xType = input.getType(input.xField);

  // Hard overrides: a date axis must be a line; never a pie over a continuous axis.
  if (xType === 'date') return 'line';
  if (xType && NUMERIC.has(xType) && (suggested === 'pie' || suggested === 'doughnut')) return heuristic;

  // pie/doughnut are interchangeable presentation choices — honor the suggestion
  // when the heuristic also chose a pie-family chart.
  if ((suggested === 'pie' || suggested === 'doughnut') && heuristic === 'pie') return suggested;

  // Otherwise trust the heuristic (data-driven) for correctness.
  return heuristic;
}
