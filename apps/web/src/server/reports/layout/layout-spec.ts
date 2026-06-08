import { z } from 'zod';

// ─── Semantic layout spec (the AI's output) ─────────────────────────────────────
//
// The AI no longer emits absolute coordinates (which caused overlaps). Instead it
// emits a SEMANTIC, document-flow spec: an ordered list of blocks. A deterministic
// server-side engine (auto-layout.ts) turns this into a CanvasState with exact
// geometry and guaranteed non-overlap, computing proportional table column widths
// from real sample data. This separates "what/where semantically" (AI) from
// "pixel geometry" (engine).

/** A value formatter hint shared across blocks. */
export const cellFormatSchema = z.enum(['text', 'number', 'currency', 'date']);
export type CellFormat = z.infer<typeof cellFormatSchema>;

/** A single labelled field (KPI card or detail row). */
const fieldItemSchema = z.object({
  field: z.string().min(1),
  label: z.string().min(1),
  format: cellFormatSchema.optional(),
});

/** A table column the AI chose to surface. Width is computed by the engine. */
const tableColumnSchema = z.object({
  field: z.string().min(1),
  header: z.string().min(1),
  format: cellFormatSchema.optional(),
});

/** A row of KPI metric cards laid side-by-side. */
const kpiRowBlockSchema = z.object({
  type: z.literal('kpiRow'),
  items: z.array(fieldItemSchema).min(1).max(6),
});

/** A data grid bound to the datasource. */
const tableBlockSchema = z.object({
  type: z.literal('table'),
  columns: z.array(tableColumnSchema).min(1).max(12),
  /** Optional grouping column (renders group headers). */
  groupBy: z.string().optional(),
  /** Sum numeric/currency columns in a totals row. */
  showTotals: z.boolean().optional(),
});

/** A chart. The engine validates/overrides chartType with data-driven heuristics. */
const chartBlockSchema = z.object({
  type: z.literal('chart'),
  chartType: z.enum(['bar', 'line', 'pie', 'doughnut', 'scatter']),
  xField: z.string().min(1),
  yField: z.string().min(1),
  title: z.string().optional(),
});

/** A single-record detail block — stacked labelled fields. */
const fieldsBlockSchema = z.object({
  type: z.literal('fields'),
  items: z.array(fieldItemSchema).min(1).max(20),
  /** Items per row (the engine wraps). Default 2. */
  columns: z.number().int().min(1).max(4).optional(),
});

/** Free-text note / paragraph. */
const textBlockSchema = z.object({
  type: z.literal('text'),
  content: z.string().min(1),
  heading: z.boolean().optional(),
});

/** Vertical whitespace. */
const spacerBlockSchema = z.object({
  type: z.literal('spacer'),
  height: z.number().int().min(4).max(200),
});

export const layoutBlockSchema = z.discriminatedUnion('type', [
  kpiRowBlockSchema,
  tableBlockSchema,
  chartBlockSchema,
  fieldsBlockSchema,
  textBlockSchema,
  spacerBlockSchema,
]);
export type LayoutBlock = z.infer<typeof layoutBlockSchema>;

/**
 * Recursively drop keys whose value is `null`. LLMs frequently emit
 * `"someOptionalField": null` instead of omitting it, which Zod's `.optional()`
 * rejects (`expected string, received null`). Stripping nulls up front lets every
 * optional field across the spec/blocks accept the model's `null` as "absent".
 */
function stripNulls(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(stripNulls);
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (v === null) continue;
      out[k] = stripNulls(v);
    }
    return out;
  }
  return value;
}

/** The full semantic spec the AI returns. `.strict()` rejects stray fields. */
export const layoutSpecSchema = z.preprocess(stripNulls, z.object({
  title: z.string().min(1),
  /** Optional subtitle / generation note shown under the title. */
  subtitle: z.string().optional(),
  primaryColor: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
  blocks: z.array(layoutBlockSchema).min(1).max(30),
}).strict());

export type LayoutSpec = z.infer<typeof layoutSpecSchema>;
