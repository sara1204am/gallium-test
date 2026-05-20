// Report Designer — shared Zod schemas (the canvas model).
//
// Produced by UX-0 (Report Designer → Gallium integration, Wave 0). Client
// and server share these: the React designer validates with them, the Route
// Handlers parse request bodies with them, the server renderer validates a
// stored canvas before rendering, and the AI suggest-layout path
// Zod-validates model output against `reportCanvasSchema` before it reaches
// the canvas.
//
// Every schema here mirrors a type in `../types/report-canvas.ts`. The
// exported `*SchemaType` aliases are `z.infer` of the schemas and are
// structurally compatible with the hand-written types — both files are kept
// in lockstep.
//
// This is the canonical schema that supersedes the loose `CanvasElement` type
// in `apps/web/src/lib/api/report-definition.ts`. `ReportElement` is a
// `z.discriminatedUnion` over `type`.

import { z } from 'zod';

import { REPORT_CANVAS_SCHEMA_VERSION } from '../types/report-canvas';

// ─── Schema version ──────────────────────────────────────────────────────────

/** Literal `1` — the current `ReportCanvas` schema version. */
export const reportCanvasSchemaVersionSchema = z.literal(
  REPORT_CANVAS_SCHEMA_VERSION,
);

// ─── Page configuration ──────────────────────────────────────────────────────

export const pageSizeSchema = z.enum(['A4', 'A3', 'A5', 'Letter', 'Legal']);

export const pageOrientationSchema = z.enum(['portrait', 'landscape']);

export const pageMarginsSchema = z
  .object({
    top: z.number().nonnegative(),
    right: z.number().nonnegative(),
    bottom: z.number().nonnegative(),
    left: z.number().nonnegative(),
  })
  .strict();

export const pageConfigSchema = z
  .object({
    size: pageSizeSchema,
    orientation: pageOrientationSchema,
    margins: pageMarginsSchema,
  })
  .strict();

// ─── Data sources ────────────────────────────────────────────────────────────

export const columnDataTypeSchema = z.enum([
  'string',
  'number',
  'boolean',
  'date',
  'datetime',
  'currency',
  'imageUrl',
]);

export const columnMetaSchema = z
  .object({
    key: z.string().min(1),
    label: z.string().min(1),
    dataType: columnDataTypeSchema,
    aggregatable: z.boolean().optional(),
  })
  .strict();

export const dataSourceSchema = z
  .object({
    id: z.string().min(1),
    queryKey: z.string().min(1),
    params: z.record(z.unknown()).optional(),
  })
  .strict();

// ─── Expressions & variables ─────────────────────────────────────────────────

export const expressionFunctionSchema = z.enum([
  'sum',
  'avg',
  'count',
  'min',
  'max',
]);

export const aggregateExpressionSchema = z
  .object({
    kind: z.literal('aggregate'),
    fn: expressionFunctionSchema,
    dataSourceId: z.string().min(1),
    column: z.string().min(1).optional(),
  })
  .strict();

export const fieldRefExpressionSchema = z
  .object({
    kind: z.literal('field'),
    dataSourceId: z.string().min(1),
    column: z.string().min(1),
  })
  .strict();

export const variableRefExpressionSchema = z
  .object({
    kind: z.literal('variable'),
    variable: z.string().min(1),
  })
  .strict();

/** The safe whitelist expression union — discriminated on `kind` (SD-2). */
export const expressionSchema = z.discriminatedUnion('kind', [
  aggregateExpressionSchema,
  fieldRefExpressionSchema,
  variableRefExpressionSchema,
]);

export const variableScopeSchema = z.enum(['report', 'page', 'group']);

export const variableSchema = z
  .object({
    name: z.string().min(1),
    expr: expressionSchema,
    scope: variableScopeSchema,
  })
  .strict();

// ─── Data binding ────────────────────────────────────────────────────────────

export const columnBindingSchema = z
  .object({
    dataSourceId: z.string().min(1),
    column: z.string().min(1),
  })
  .strict();

export const variableBindingSchema = z
  .object({
    variable: z.string().min(1),
  })
  .strict();

/** A binding to a data-source column or a computed variable. */
export const dataBindingSchema = z.union([
  columnBindingSchema,
  variableBindingSchema,
]);

// ─── Element-shared geometry & styling ───────────────────────────────────────

export const textAlignSchema = z.enum(['left', 'center', 'right', 'justify']);

export const elementStyleSchema = z
  .object({
    fontSize: z.number().positive().optional(),
    fontWeight: z.enum(['normal', 'bold']).optional(),
    fontStyle: z.enum(['normal', 'italic']).optional(),
    color: z.string().optional(),
    backgroundColor: z.string().optional(),
    textAlign: textAlignSchema.optional(),
    borderWidth: z.number().nonnegative().optional(),
    borderColor: z.string().optional(),
    borderRadius: z.number().nonnegative().optional(),
    padding: z.number().nonnegative().optional(),
  })
  .strict();

/** Geometry + identity + styling shared by every element variant. */
const elementBaseShape = {
  id: z.string().uuid(),
  x: z.number(),
  y: z.number(),
  w: z.number().nonnegative(),
  h: z.number().nonnegative(),
  style: elementStyleSchema.optional(),
};

// ─── Element catalog (REPORT_DESIGNER_DESIGN §5) ──────────────────────────────

export const labelElementSchema = z
  .object({
    ...elementBaseShape,
    type: z.enum(['label', 'text']),
    text: z.string(),
  })
  .strict();

/**
 * Named `reportFieldElementSchema` (not `fieldElementSchema`) to avoid
 * colliding with the Form Engine's `fieldElementSchema` exported from the same
 * `@ga10/shared` barrel.
 */
export const reportFieldElementSchema = z
  .object({
    ...elementBaseShape,
    type: z.literal('field'),
    binding: dataBindingSchema,
    format: z.string().optional(),
  })
  .strict();

export const tableColumnSchema = z
  .object({
    column: z.string().min(1),
    header: z.string().min(1),
    width: z.number().positive().optional(),
    align: textAlignSchema.optional(),
  })
  .strict();

export const tableElementSchema = z
  .object({
    ...elementBaseShape,
    type: z.literal('table'),
    dataSourceId: z.string().min(1),
    columns: z.array(tableColumnSchema),
  })
  .strict();

export const chartTypeSchema = z.enum(['bar', 'line', 'area', 'pie', 'donut']);

export const chartElementSchema = z
  .object({
    ...elementBaseShape,
    type: z.literal('chart'),
    chartType: chartTypeSchema,
    dataSourceId: z.string().min(1),
    categoryColumn: z.string().min(1),
    valueColumns: z.array(z.string().min(1)).min(1),
    title: z.string().optional(),
  })
  .strict();

export const kpiElementSchema = z
  .object({
    ...elementBaseShape,
    type: z.literal('kpi'),
    binding: dataBindingSchema,
    label: z.string(),
    format: z.string().optional(),
  })
  .strict();

export const imageElementSchema = z
  .object({
    ...elementBaseShape,
    type: z.literal('image'),
    assetKey: z.string().optional(),
    binding: dataBindingSchema.optional(),
    alt: z.string().optional(),
    fit: z.enum(['contain', 'cover', 'fill']).optional(),
  })
  .strict();

export const shapeKindSchema = z.enum(['rectangle', 'line', 'ellipse']);

export const shapeElementSchema = z
  .object({
    ...elementBaseShape,
    type: z.literal('shape'),
    shape: shapeKindSchema,
  })
  .strict();

export const subreportElementSchema = z
  .object({
    ...elementBaseShape,
    type: z.literal('subreport'),
    reportDefinitionId: z.string().min(1),
  })
  .strict();

export const pageBreakElementSchema = z
  .object({
    ...elementBaseShape,
    type: z.literal('pageBreak'),
  })
  .strict();

/**
 * The element catalog — a discriminated union over `type`
 * (REPORT_DESIGNER_DESIGN §5). `label`/`text` share one renderer schema
 * (a two-value enum discriminant), which `z.discriminatedUnion` accepts.
 */
export const reportElementSchema = z.discriminatedUnion('type', [
  labelElementSchema,
  reportFieldElementSchema,
  tableElementSchema,
  chartElementSchema,
  kpiElementSchema,
  imageElementSchema,
  shapeElementSchema,
  subreportElementSchema,
  pageBreakElementSchema,
]);

// ─── Bands ───────────────────────────────────────────────────────────────────

export const bandKindSchema = z.enum([
  'title',
  'pageHeader',
  'detail',
  'summary',
  'pageFooter',
]);

export const bandSchema = z
  .object({
    kind: bandKindSchema,
    height: z.number().nonnegative(),
    repeatsOver: z.string().min(1).optional(),
    elements: z.array(reportElementSchema),
  })
  .strict();

// ─── The canvas ──────────────────────────────────────────────────────────────

/**
 * The canonical, versioned report canvas — the value stored in the
 * `report_definition.canvas` JSON column. The single Wave-0 contract every
 * Report Designer agent codes against (REPORT_DESIGNER_DESIGN §4). Supersedes
 * the loose `CanvasElement` in `apps/web/src/lib/api/report-definition.ts`.
 */
export const reportCanvasSchema = z
  .object({
    schemaVersion: reportCanvasSchemaVersionSchema,
    page: pageConfigSchema,
    dataSources: z.array(dataSourceSchema),
    variables: z.array(variableSchema),
    bands: z.array(bandSchema),
  })
  .strict();

// ─── Report definition kind ──────────────────────────────────────────────────

/** `report_definition.kind` — user-authored report vs reusable template. */
export const reportDefinitionKindSchema = z.enum(['report', 'template']);

// ─── Inferred type aliases ───────────────────────────────────────────────────
// `z.infer` aliases for the schemas above. Structurally compatible with the
// hand-written types in `../types/report-canvas.ts`; prefer importing the
// named interfaces from there for hand-authored code, these for
// schema-derived code.

export type PageSizeSchemaType = z.infer<typeof pageSizeSchema>;
export type PageOrientationSchemaType = z.infer<typeof pageOrientationSchema>;
export type PageMarginsSchemaType = z.infer<typeof pageMarginsSchema>;
export type PageConfigSchemaType = z.infer<typeof pageConfigSchema>;
export type ColumnDataTypeSchemaType = z.infer<typeof columnDataTypeSchema>;
export type ColumnMetaSchemaType = z.infer<typeof columnMetaSchema>;
export type DataSourceSchemaType = z.infer<typeof dataSourceSchema>;
export type ExpressionFunctionSchemaType = z.infer<
  typeof expressionFunctionSchema
>;
export type AggregateExpressionSchemaType = z.infer<
  typeof aggregateExpressionSchema
>;
export type FieldRefExpressionSchemaType = z.infer<
  typeof fieldRefExpressionSchema
>;
export type VariableRefExpressionSchemaType = z.infer<
  typeof variableRefExpressionSchema
>;
export type ExpressionSchemaType = z.infer<typeof expressionSchema>;
export type VariableScopeSchemaType = z.infer<typeof variableScopeSchema>;
export type VariableSchemaType = z.infer<typeof variableSchema>;
export type ColumnBindingSchemaType = z.infer<typeof columnBindingSchema>;
export type VariableBindingSchemaType = z.infer<typeof variableBindingSchema>;
export type DataBindingSchemaType = z.infer<typeof dataBindingSchema>;
export type TextAlignSchemaType = z.infer<typeof textAlignSchema>;
export type ElementStyleSchemaType = z.infer<typeof elementStyleSchema>;
export type LabelElementSchemaType = z.infer<typeof labelElementSchema>;
export type ReportFieldElementSchemaType = z.infer<
  typeof reportFieldElementSchema
>;
export type TableColumnSchemaType = z.infer<typeof tableColumnSchema>;
export type TableElementSchemaType = z.infer<typeof tableElementSchema>;
export type ChartTypeSchemaType = z.infer<typeof chartTypeSchema>;
export type ChartElementSchemaType = z.infer<typeof chartElementSchema>;
export type KpiElementSchemaType = z.infer<typeof kpiElementSchema>;
export type ImageElementSchemaType = z.infer<typeof imageElementSchema>;
export type ShapeKindSchemaType = z.infer<typeof shapeKindSchema>;
export type ShapeElementSchemaType = z.infer<typeof shapeElementSchema>;
export type SubreportElementSchemaType = z.infer<
  typeof subreportElementSchema
>;
export type PageBreakElementSchemaType = z.infer<
  typeof pageBreakElementSchema
>;
export type ReportElementSchemaType = z.infer<typeof reportElementSchema>;
export type BandKindSchemaType = z.infer<typeof bandKindSchema>;
export type BandSchemaType = z.infer<typeof bandSchema>;
export type ReportCanvasSchemaType = z.infer<typeof reportCanvasSchema>;
export type ReportDefinitionKindSchemaType = z.infer<
  typeof reportDefinitionKindSchema
>;

// ─── Custom Query Definition Schemas ──────────────────────────────────────────

export const queryFilterOperatorSchema = z.enum([
  'equals',
  'contains',
  'lt',
  'gt',
  'lte',
  'gte',
  'in',
  'not',
  'notIn',
  'startsWith',
  'endsWith',
]);

export const queryFilterSchema = z
  .object({
    field: z.string().min(1),
    operator: queryFilterOperatorSchema,
    value: z.any(),
  })
  .strict();

export const relationPathSchema = z.array(z.string().min(1));

export const customQueryDefinitionSchema = z
  .object({
    id: z.string().optional(),
    name: z.string().min(1).max(200),
    description: z.string().nullable().optional(),
    models: z.array(z.string().min(1)).min(1),
    relations: z.array(relationPathSchema),
    columns: z.array(z.string().min(1)).min(1),
    filters: z.array(queryFilterSchema),
  })
  .strict();

export type QueryFilterOperatorSchemaType = z.infer<typeof queryFilterOperatorSchema>;
export type QueryFilterSchemaType = z.infer<typeof queryFilterSchema>;
export type RelationPathSchemaType = z.infer<typeof relationPathSchema>;
export type CustomQueryDefinitionSchemaType = z.infer<typeof customQueryDefinitionSchema>;

