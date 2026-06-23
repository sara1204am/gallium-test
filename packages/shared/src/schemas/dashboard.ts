// Dashboard Builder — shared Zod schemas (request bodies + persisted shapes).
//
// Client and server share these: the React dashboard UI validates with them,
// the Route Handlers parse request bodies with them, and the AI custom-widget
// path Zod-validates model output against `aiSpecSchema` (the normalizeSpec
// clamps) before the spec reaches a `WidgetInstance`.
//
// Every schema here mirrors a type in `../types/dashboard.ts`; the exported
// `*SchemaType` aliases are `z.infer` of the schemas and are structurally
// compatible with the hand-written types. Keep the two files in lockstep.

import { z } from 'zod';

// ─── Layout primitives ───────────────────────────────────────────────────────

export const widgetSizeEnum = z.enum(['S', 'M', 'L', 'FULL']);

export const dashboardDensityEnum = z.enum(['compact', 'comfortable']);

export const widgetToneEnum = z.enum([
  'blue',
  'violet',
  'amber',
  'green',
  'red',
  'cyan',
]);

// ─── Widget taxonomy ─────────────────────────────────────────────────────────

/** Catalog widget types (original 14 + Casper case-management E2) plus `custom` for AI-generated widgets. */
export const widgetTypeEnum = z.enum([
  'kpi.beneficiaries',
  'kpi.documents',
  'kpi.library',
  'kpi.notifications',
  'kpi.formCompletion',
  // Casper case-management KPIs (sub-project E2)
  'kpi.casesActive',
  'kpi.enrollmentsActive',
  'kpi.formsPendingValidation',
  'kpi.avgOutcomeImprovement',
  'list.recentDocuments',
  'list.recentBeneficiaries',
  'list.topViewed',
  'list.topDownloaded',
  'list.formAssignments',
  'chart.beneficiariesByOffice',
  'chart.beneficiariesByStatus',
  'chart.beneficiaryTrend',
  // Casper case-management charts (sub-project E2)
  'chart.casesByStatus',
  'chart.enrollmentsByService',
  'chart.casesByOffice',
  'chart.riskDistribution',
  'chart.riskTrend',
  'chart.outcomeChangeByIndicator',
  'chart.engagementsByPathway',
  'chart.newIntakesTrend',
  'chart.formsFinalizedTrend',
  'feed.activity',
  'custom',
]);

// ─── Dashboard config & widget instance ──────────────────────────────────────

export const dashboardConfigSchema = z
  .object({
    columns: z.union([
      z.literal(1),
      z.literal(2),
      z.literal(3),
      z.literal(4),
    ]),
    density: dashboardDensityEnum,
    defaultSize: widgetSizeEnum.optional(),
    // P2-reserved (optional, unused in P1):
    filters: z
      .object({
        dateRange: z.tuple([z.string(), z.string()]).optional(),
        officeId: z.string().optional(),
      })
      .strict()
      .optional(),
    refreshIntervalSec: z.number().int().positive().optional(),
  })
  .strict();

export const widgetInstanceSchema = z
  .object({
    id: z.string().uuid(),
    type: widgetTypeEnum,
    title: z.string().max(120).optional(),
    size: widgetSizeEnum,
    config: z.record(z.unknown()),
  })
  .strict();

export const dashboardLayoutSchema = z.array(widgetInstanceSchema);

// ─── Request bodies ──────────────────────────────────────────────────────────

/** `POST /api/dashboards` body. */
export const dashboardCreateSchema = z
  .object({
    name: z.string().min(1).max(120),
    icon: z.string().max(60).optional(),
    template: z.enum(['blank', 'summary', 'operations']).optional(),
  })
  .strict();

/** `PATCH /api/dashboards/:id` body — partial autosave update. */
export const dashboardPatchSchema = z
  .object({
    name: z.string().min(1).max(120).optional(),
    icon: z.string().max(60).optional(),
    config: dashboardConfigSchema.optional(),
    layout: dashboardLayoutSchema.optional(),
  })
  .strict();

/** `POST /api/dashboards/reorder` body. */
export const reorderSchema = z
  .object({
    orderedIds: z.array(z.string().uuid()),
  })
  .strict();

/** `POST /api/dashboards/widget-data` body. */
export const widgetDataRequestSchema = z
  .object({
    source: widgetTypeEnum,
    config: z.record(z.unknown()).optional(),
    // P2-reserved scoping/filter overrides.
    filters: z
      .object({
        dateRange: z.tuple([z.string(), z.string()]).optional(),
        officeId: z.string().optional(),
      })
      .strict()
      .optional(),
  })
  .strict();

// ─── AI custom widget ────────────────────────────────────────────────────────

/** `POST /api/dashboards/ai-widget` body — the AI generation request. */
export const aiWidgetRequestSchema = z
  .object({
    prompt: z.string().min(1).max(600),
    widgetType: z.enum(['auto', 'metric', 'bar', 'line', 'pie', 'list']),
  })
  .strict();

/** AI spec list row — re-uses the `ListRow` shape (title + optional facets). */
export const aiSpecRowSchema = z
  .object({
    title: z.string(),
    sub: z.string().optional(),
    meta: z.string().optional(),
    pill: z.string().optional(),
    icon: z.string().optional(),
    tone: widgetToneEnum.optional(),
  })
  .strict();

/**
 * The normalized AI custom-widget spec — implements the `normalizeSpec`
 * clamps: `viz` ∈ metric/bar/line/pie/list; `tone` enum; `icon` must start
 * with `pi-`; `rows` length ≤ 6; `labels`/`values` length ≤ 8; value/subtitle/
 * title are strings. Validated before the spec is written to a `custom`
 * widget's `config.spec`.
 */
export const aiSpecSchema = z
  .object({
    title: z.string(),
    subtitle: z.string().optional(),
    viz: z.enum(['metric', 'bar', 'line', 'pie', 'list']),
    icon: z.string().startsWith('pi-'),
    tone: widgetToneEnum,
    value: z.string().optional(),
    trend: z.number().optional(),
    spark: z.array(z.number()).max(8).optional(),
    labels: z.array(z.string()).max(8).optional(),
    values: z.array(z.number()).max(8).optional(),
    rows: z.array(aiSpecRowSchema).max(6).optional(),
  })
  .strict();

// ─── Inferred type aliases ───────────────────────────────────────────────────

export type WidgetSizeSchemaType = z.infer<typeof widgetSizeEnum>;
export type DashboardDensitySchemaType = z.infer<typeof dashboardDensityEnum>;
export type WidgetToneSchemaType = z.infer<typeof widgetToneEnum>;
export type WidgetTypeSchemaType = z.infer<typeof widgetTypeEnum>;
export type DashboardConfigSchemaType = z.infer<typeof dashboardConfigSchema>;
export type WidgetInstanceSchemaType = z.infer<typeof widgetInstanceSchema>;
export type DashboardLayoutSchemaType = z.infer<typeof dashboardLayoutSchema>;
export type DashboardCreateSchemaType = z.infer<typeof dashboardCreateSchema>;
export type DashboardPatchSchemaType = z.infer<typeof dashboardPatchSchema>;
export type ReorderSchemaType = z.infer<typeof reorderSchema>;
export type WidgetDataRequestSchemaType = z.infer<
  typeof widgetDataRequestSchema
>;
export type AiWidgetRequestSchemaType = z.infer<typeof aiWidgetRequestSchema>;
export type AiSpecRowSchemaType = z.infer<typeof aiSpecRowSchema>;
export type AiSpecSchemaType = z.infer<typeof aiSpecSchema>;
