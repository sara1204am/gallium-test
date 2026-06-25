import { layoutSpecSchema, type LayoutSpec } from '@/server/reports/layout/layout-spec';

// The AI now emits a SEMANTIC layout spec (ordered blocks, no pixel coordinates).
// A deterministic engine (server/reports/layout/auto-layout.ts) turns it into a
// CanvasState with exact, non-overlapping geometry and proportional column widths.
// This removes the overlap problem at the root: the model never produces geometry.

export const systemPrompt = `
You design report layouts. Output ONE valid JSON object: a SEMANTIC LAYOUT SPEC.
Do NOT output coordinates, x/y/w/h, pages, or pixels — a layout engine computes
geometry. Choose WHAT blocks appear and IN WHAT ORDER (top to bottom).

Spec shape:
{"title":"str","subtitle":"str?","primaryColor":"#RRGGBB?","blocks":[ <block>, ... ]}

Block types (discriminated by "type"):
- {"type":"kpiRow","items":[{"field":"k","label":"L","format":"text|number|currency|date"}]}  // 1-6 metric cards in a row
- {"type":"table","columns":[{"field":"k","header":"L","format":"..."}],"groupBy":"k?","showTotals":bool?}  // 1-12 cols
- {"type":"chart","chartType":"bar|line|pie|doughnut|scatter","xField":"k","yField":"k","title":"str?"}
- {"type":"fields","items":[{"field":"k","label":"L","format":"..."}],"columns":1-4?}  // single-record detail
- {"type":"text","content":"str","heading":bool?}
- {"type":"spacer","height":n}

rowMode rules:
- "multiple": prefer a "table" with the most relevant columns, optionally a "chart" and a "kpiRow" of aggregates. NEVER use "fields".
- "single": use "fields" blocks for the record's data. NEVER use "table" or "chart".

CHART HEURISTICS (strict - pick chartType from the data; the engine also
validates): a DATE/time x-axis => "line"; a categorical x-axis with a numeric value
and few categories => "pie", many categories => "bar"; two numeric axes => "scatter".

Use only fields present in the provided columns. Keep tables to the columns that
matter (4-8 is ideal). Choose a professional primaryColor. Output JSON only, no markdown.
`.trim();

/** Business goal the user picked in the wizard, steering the block selection. */
export type LayoutGoal = 'analyze' | 'indicators' | 'formal' | 'detail';

export interface LayoutGenerateInput {
  name: string;
  description?: string;
  rowMode: 'single' | 'multiple';
  columns: Array<{ key: string; label: string; type: string }>;
  /** A few real rows so the model can pick the right columns/charts. */
  sampleData?: Record<string, unknown>[];
  language?: string;
  // ── User preferences (optional; absent = fully automatic) ──────────────────────
  goal?: LayoutGoal;
  /** Free text: what information the user wants to emphasize. */
  highlight?: string;
  orientation?: 'portrait' | 'landscape';
  /** What to visualize: 'tables' | 'charts' | 'both' | 'auto'. */
  visualize?: 'tables' | 'charts' | 'both' | 'auto';
  /** Number of KPI cards (0 = none). */
  kpiCount?: number;
  /** Number of tables. */
  tableCount?: number;
  /** Force a totals row on the table. */
  tableTotals?: boolean;
  /** Number of charts. */
  chartCount?: number;
  /** Column key to group the table by. */
  groupBy?: string;
  /** Preferred chart type (soft preference; data may still dictate another). */
  preferredChart?: 'bar' | 'line' | 'pie';
  /** Cap the number of table columns to the most relevant ones. */
  maxTableColumns?: number;
}

const GOAL_DIRECTIVE: Record<LayoutGoal, string> = {
  analyze: 'Goal: ANALYZE data (compare, find trends). Prefer a kpiRow + a chart + a table.',
  indicators: 'Goal: HIGHLIGHT KEY INDICATORS. Prefer a prominent kpiRow and a chart; a table is optional.',
  formal: 'Goal: a FORMAL report to export/print. Prefer a clean table with totals; avoid charts unless clearly useful.',
  detail: 'Goal: view a SINGLE RECORD detail. Use only "fields" blocks.',
};

export function userPrompt(input: LayoutGenerateInput): string {
  const sample = (input.sampleData ?? []).slice(0, 5);

  // Build an explicit preferences block so the model honors the user's intent.
  const prefs: string[] = [];
  if (input.goal) prefs.push(GOAL_DIRECTIVE[input.goal]);
  if (input.highlight?.trim()) prefs.push(`Emphasize (reflect in column/chart/KPI choices and ordering): ${input.highlight.trim()}`);
  if (input.visualize === 'tables') prefs.push('Use a TABLE layout; do NOT add charts.');
  else if (input.visualize === 'charts') prefs.push('Use CHARTS; avoid large data tables.');
  else if (input.visualize === 'both') prefs.push('Include BOTH a table and at least one chart.');
  if (input.kpiCount === 0) prefs.push('Do NOT include any KPI cards.');
  else if (input.kpiCount) prefs.push(`Include about ${input.kpiCount} KPI metric cards.`);
  if (input.tableCount) prefs.push(`Include about ${input.tableCount} table(s).`);
  if (input.chartCount) prefs.push(`Include about ${input.chartCount} chart(s).`);
  if (input.tableTotals) prefs.push('The table MUST set showTotals=true.');
  if (input.groupBy) prefs.push(`Group the table by the field "${input.groupBy}".`);
  if (input.preferredChart) prefs.push(`Prefer "${input.preferredChart}" charts when a chart fits, unless the data clearly needs another type.`);
  if (input.maxTableColumns) prefs.push(`Keep tables to at most ${input.maxTableColumns} columns (the most relevant ones).`);
  if (input.orientation === 'landscape') prefs.push('The page is LANDSCAPE (wide): you may surface a few more table columns or more KPIs per row.');

  return `Name:${input.name}${input.description ? `\nDesc:${input.description}` : ''}
Mode:${input.rowMode}
Lang:${input.language ?? 'es'}
Cols:${JSON.stringify(input.columns)}
SampleRows:${JSON.stringify(sample)}${prefs.length ? `\nPreferences:\n- ${prefs.join('\n- ')}` : ''}`;
}

// The AI's output schema is the semantic spec (geometry is computed by the engine).
export const outputSchema = layoutSpecSchema;
export type LayoutGenerateOutput = LayoutSpec;

export const meta = {
  surface: 'wizard-layout-generate',
  model: 'claude-sonnet-4-6',
  maxInputTokens: 3500,
  maxOutputTokens: 2000,
} as const;
