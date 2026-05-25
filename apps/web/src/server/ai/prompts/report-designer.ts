// P-RD-1 — Report Designer: AI Layout Suggestion.
//
// Given a query key, its column metadata, and an optional row sample, the model
// returns a complete ReportCanvas JSON object ready to be Zod-validated and
// loaded into the designer canvas.
//
// Model: Sonnet (claude-sonnet-4-6) — bounded structured-output task; Sonnet
//        handles the multi-element schema reasoning well without Opus overhead
//        (SD-3 per REPORT_DESIGNER_DESIGN.md §7.2).
//
// Route: POST /api/reports/ai/suggest-layout (RD-4 scope).
// Surface tag: "report-designer" in ai_prompt_log.
//
// Output is Zod-validated against `reportCanvasSchema` from @ga10/shared
// before it reaches the caller. Invalid output → blank-canvas fallback.
//
// Token budget: 3 k input + 4 k output (bumped from 2 k — complex queries with
// many columns produce ReportCanvas JSON that exceeds 2 k and truncates mid-JSON).
//
// Prompt ID: P-RD-1.

import { z } from 'zod';
import type { ColumnMeta } from '@ga10/shared';

// ─── Prompt ───────────────────────────────────────────────────────────────────

export const systemPrompt = `
You are an expert report layout designer for a JasperReports-like banded report system.

Given a data source query key, its column metadata, and an optional sample of rows,
produce a complete report canvas layout as a JSON object.

The JSON you return MUST conform exactly to this structure (schemaVersion is always 1):

{
  "schemaVersion": 1,
  "page": {
    "size": "A4",
    "orientation": "portrait",
    "margins": { "top": 40, "right": 40, "bottom": 40, "left": 40 }
  },
  "dataSources": [
    { "id": "main", "queryKey": "<the provided queryKey>", "params": {} }
  ],
  "variables": [
    {
      "name": "totalCount",
      "expr": { "kind": "aggregate", "fn": "count", "dataSourceId": "main" },
      "scope": "report"
    }
  ],
  "bands": [
    {
      "kind": "title",
      "height": 80,
      "elements": [
        {
          "id": "<uuid>",
          "type": "label",
          "text": "<descriptive report title>",
          "x": 0, "y": 16, "w": 720, "h": 40,
          "style": { "fontSize": 22, "fontWeight": "bold", "textAlign": "center" }
        }
      ]
    },
    {
      "kind": "pageHeader",
      "height": 30,
      "elements": []
    },
    {
      "kind": "detail",
      "height": 24,
      "repeatsOver": "main",
      "elements": [
        /* One "field" element per visible column, placed left-to-right */
      ]
    },
    {
      "kind": "summary",
      "height": 60,
      "elements": [
        /* KPI element showing the count variable, plus a label */
      ]
    },
    {
      "kind": "pageFooter",
      "height": 30,
      "elements": []
    }
  ]
}

Rules:
- Output valid JSON ONLY. No prose, no markdown fences, no extra keys.
- Every element MUST have a unique UUID v4 "id" field.
- Every element MUST have numeric x, y, w, h (all non-negative).
- Element types allowed: "label", "text", "field", "table", "chart", "kpi", "image", "shape", "pageBreak".
- A "field" element MUST have a "binding" with "dataSourceId" and "column" matching a real column key.
- A "table" element MUST have a "dataSourceId" and "columns" array (each with "column" and "header").
- A "chart" element MUST have chartType (bar|line|area|pie|donut), dataSourceId, categoryColumn, valueColumns[].
- A "kpi" element MUST have "binding" (use { "variable": "<varName>" } for computed vars).
- Variables: each must have "name", "scope" (report|page|group), and "expr".
  - Aggregate expr: { "kind": "aggregate", "fn": "count|sum|avg|min|max", "dataSourceId": "...", "column"?: "..." }
  - Field ref expr: { "kind": "field", "dataSourceId": "...", "column": "..." }
- DataSource id must be "main". Use queryKey exactly as supplied.
- For numeric/currency columns, prefer a KPI in the summary band and a "table" element in detail.
- For date columns, place them as "field" elements in the detail band.
- Do NOT include more than 8 detail-band elements; prefer a table element that spans all columns instead.
- Do NOT invent column names not present in the provided column metadata.
- Arrange detail band elements evenly across the page width (720px usable at A4 portrait).
- pageFooter may include a "Generated on {{generatedAt}}" label element.
`.trim();

export interface SuggestLayoutInput {
  /** Runner.ts whitelist query key, e.g. "beneficiary-list". */
  queryKey: string;
  /** Column metadata for the selected query. */
  columns: ColumnMeta[];
  /** Optional sample rows (first 5–10 rows) as plain objects. PII must be stripped before passing here. */
  sampleRows?: Record<string, unknown>[];
}

export function userPrompt(input: SuggestLayoutInput): string {
  const colLines = input.columns.map(
    (c) =>
      `  - key: "${c.key}", dataType: "${c.dataType}", aggregatable: ${c.aggregatable ?? false}`,
  );

  const sampleSection =
    input.sampleRows && input.sampleRows.length > 0
      ? `\nSample rows (first ${input.sampleRows.length}):\n${JSON.stringify(input.sampleRows, null, 2)}\n`
      : '\n(No sample rows provided — infer layout from column metadata only.)\n';

  return `
Query key: "${input.queryKey}"

Columns (${input.columns.length}):
${colLines.join('\n')}
${sampleSection}
Design a complete report canvas for this data source. Follow the system prompt rules exactly.
Return only the JSON object — no prose, no markdown fences.
`.trim();
}

// Output schema matches reportCanvasSchema from @ga10/shared; duplicated here
// so the prompt module is self-contained for the AI_PROMPT_LIBRARY registry.
// The route handler re-validates against the canonical reportCanvasSchema.
export const outputSchema = z.object({
  schemaVersion: z.literal(1),
  page: z.object({
    size: z.enum(['A4', 'A3', 'A5', 'Letter', 'Legal']),
    orientation: z.enum(['portrait', 'landscape']),
    margins: z.object({
      top: z.number().nonnegative(),
      right: z.number().nonnegative(),
      bottom: z.number().nonnegative(),
      left: z.number().nonnegative(),
    }),
  }),
  dataSources: z.array(z.object({ id: z.string(), queryKey: z.string(), params: z.record(z.unknown()).optional() })),
  variables: z.array(z.unknown()),
  bands: z.array(z.object({ kind: z.string(), height: z.number().nonnegative(), elements: z.array(z.unknown()) })),
});

export type SuggestLayoutOutput = z.infer<typeof outputSchema>;

export const meta = {
  surface: 'report-designer',
  promptId: 'P-RD-1',
  // Sonnet per SD-3 (REPORT_DESIGNER_DESIGN §10): bounded structured output.
  model: 'claude-sonnet-4-6',
  maxInputTokens: 3_000,
  maxOutputTokens: 4_000,
  latencyBudgetMs: 8_000,
} as const;
