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

export interface LayoutGenerateInput {
  name: string;
  description?: string;
  rowMode: 'single' | 'multiple';
  columns: Array<{ key: string; label: string; type: string }>;
  /** A few real rows so the model can pick the right columns/charts. */
  sampleData?: Record<string, unknown>[];
  language?: string;
}

export function userPrompt(input: LayoutGenerateInput): string {
  const sample = (input.sampleData ?? []).slice(0, 5);
  return `Name:${input.name}${input.description ? `\nDesc:${input.description}` : ''}
Mode:${input.rowMode}
Lang:${input.language ?? 'es'}
Cols:${JSON.stringify(input.columns)}
SampleRows:${JSON.stringify(sample)}`;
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
