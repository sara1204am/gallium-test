// Form Engine — shared Zod schemas.
//
// Produced by FE-0 (Form Engine → Gallium integration). Client and server
// share these: the React editor validates with them via @hookform/resolvers,
// the Route Handlers parse request bodies with them, and the package builder
// validates the publish artifact against `formEnginePackageSchema`.
//
// Every schema here mirrors a type in `../types/form-engine.ts`. The exported
// `*Type` aliases are `z.infer` of the schemas and are structurally
// compatible with the hand-written types in that file — both files are kept
// in lockstep.
//
// ───────────────────────────────────────────────────────────────────────────
// `.ga10form` RECONCILIATION DECISION (PLAN §5, risk R4)
// ───────────────────────────────────────────────────────────────────────────
// The PLAN says "the package format IS the `.ga10form` format" and asks for
// ONE canonical schema. Investigation found that the name `.ga10form` is
// currently used for TWO genuinely different artifacts:
//
//   1. The EXISTING marketplace `.ga10form` — `ga10formSchema` in
//      `apps/web/src/server/http/schemas/marketplace.ts`. It is a
//      SINGLE-FORM transfer envelope: `{ schemaVersion: 1, listing, form,
//      fieldConfigs[] }`. It moves one `form_definition` (+ its v3 field
//      configs) between Gallium instances via the Marketplace import/export.
//
//   2. The Form Engine PACKAGE (this file, `formEnginePackageSchema`) — a
//      MULTI-form publish artifact: `{ package, services[], forms[],
//      catalogs[], i18n }` (integration-guide §4, package format v0.4.x).
//      It is the output of "Publish" and is applied in-process to the
//      runtime tables.
//
// These are not the same shape and cannot be collapsed into one schema
// without breaking either Marketplace import/export or the publish artifact.
//
// DECISION: KEPT SEPARATE, with a single canonical home per artifact.
//   - The Form Engine PACKAGE schema is canonical and lives ONLY here
//     (`formEnginePackageSchema`). FE-3 (package builder + publish) and any
//     future Marketplace/Standalone publish-of-a-package path import it from
//     `@ga10/shared` — there is exactly one package schema in the repo.
//   - The marketplace single-form `.ga10form` envelope stays as-is in
//     `marketplace.ts`; it is a different concern (one form, not a package)
//     and predates Form Engine. It is NOT duplicated here.
//   - To remove the naming collision, downstream agents should treat the
//     Form Engine artifact as the "Form Engine package" (extension may stay
//     `.ga10form` for the file, but the schema name is unambiguous). FE-INT
//     should note this in `DATA_MODEL.md` when re-pointing Marketplace at the
//     new upstream.
//
// Net: ONE canonical schema PER artifact, no drift, no duplicate package
// shape. Risk R4 is resolved by disambiguation rather than a forced merge.
// ───────────────────────────────────────────────────────────────────────────

import { z } from 'zod';

// ─── Reusable primitives ─────────────────────────────────────────────────────

/** An 8-char hex stable identity key (uid). */
export const uidSchema = z
  .string()
  .regex(/^[0-9a-fA-F]{8}$/, 'uid must be 8 hex characters');

/** A literal string keyed by language code. */
export const i18nMapSchema = z.record(z.string());

// ─── Field-level schemas ─────────────────────────────────────────────────────

export const formEngineFieldTypeSchema = z.enum([
  'text',
  'textarea',
  'number',
  'select',
  'multiselect',
  'radio',
  'checkbox',
  'datetime',
  'message',
  'upload',
  'rating',
  'editor',
  'calculate',
  'hidden',
]);

export const fieldValidatorsSchema = z
  .object({
    required: z.boolean().optional(),
    constraint: z.string().optional(),
    constraintMessage: i18nMapSchema.optional(),
    relevant: z.string().optional(),
  })
  .strict();

export const fieldOptionSchema = z
  .object({
    value: z.string(),
    label: z.string(),
    uid: uidSchema.optional(),
  })
  .strict();

export const leafFieldSchema = z
  .object({
    type: formEngineFieldTypeSchema,
    key: z.string().min(1),
    uid: uidSchema.optional(),
    label: z.string().optional(),
    validators: fieldValidatorsSchema.optional(),
    calculation: z.string().optional(),
    default: z.union([z.string(), z.number(), z.boolean(), z.null()]).optional(),
    hidden: z.boolean().optional(),
    catalogCode: z.string().optional(),
    linkedColumnKey: z.string().optional(),
    options: z.array(fieldOptionSchema).optional(),
    step: z.number().optional(),
    maxFractionDigits: z.number().int().optional(),
    showTime: z.boolean().optional(),
    maxSize: z.number().int().optional(),
    formats: z.array(z.string()).optional(),
    text: z.string().optional(),
    severity: z.enum(['info', 'warn', 'error', 'success']).optional(),
  })
  .strict();

export const sectionSentinelSchema = z
  .object({
    type: z.literal('title'),
    text: z.string(),
    style: z.literal('section'),
  })
  .strict();

/**
 * One entry in a form's `schema[]`. Discriminated on `type`: `'title'` ⇒
 * section sentinel, anything else ⇒ leaf field.
 */
export const fieldElementSchema = z.union([
  sectionSentinelSchema,
  leafFieldSchema,
]);

// ─── Workbench form ──────────────────────────────────────────────────────────

export const workbenchFormStatusSchema = z.enum([
  'uploaded',
  'analyzing',
  'analyzed',
  'ready',
  'approved',
]);

export const formEngineFormRoleSchema = z.enum([
  'data-collection',
  'common-fields',
]);

export const choiceListMetaEntrySchema = z
  .object({
    uid: uidSchema.optional(),
    backfilled: z.boolean().optional(),
    type: z.string().optional(),
    catalogId: z.string().optional(),
  })
  .strict();

export const columnTypeSchema = z.enum(['text', 'number', 'date', 'boolean', 'select']);

export const tableColumnDefSchema = z
  .object({
    id: z.string().min(1),
    name: z.string().min(1).max(120),
    type: columnTypeSchema,
    linkedFieldKeys: z.array(z.string()),
  })
  .strict();

export const workbenchFormSchema = z
  .object({
    id: z.string(),
    projectId: z.string(),
    componentId: z.string().nullable(),
    serviceId: z.string().nullable(),
    formId: z.string(),
    title: z.string(),
    titleI18n: i18nMapSchema.nullable(),
    uid: uidSchema.nullable(),
    fileName: z.string(),
    fileSize: z.number().int().nonnegative(),
    fileType: z.string(),
    fileKey: z.string().nullable(),
    status: workbenchFormStatusSchema,
    serviceGroup: z.string().nullable(),
    fields: z.array(fieldElementSchema),
    columns: z.array(tableColumnDefSchema).optional(),
    choiceLists: z.record(z.array(fieldOptionSchema)),
    choiceListMeta: z.record(choiceListMetaEntrySchema),
    detectedType: z.string().nullable(),
    detectedLanguages: z.array(z.string()).nullable(),
    confidence: z.number().nullable(),
    analyzeError: z.string().nullable(),
    schema: z.array(fieldElementSchema).nullable(),
    role: formEngineFormRoleSchema,
    currentVersion: z.number().int().nonnegative(),
    reviewerApproved: z.boolean(),
    reviewerApprovedAt: z.string().nullable(),
    reviewerApprovedBy: z.string().nullable(),
    note: z.string().nullable(),
    createdAt: z.string(),
    updatedAt: z.string(),
  })
  .strict();

// ─── Catalog ─────────────────────────────────────────────────────────────────

export const catalogOptionSchema = z
  .object({
    uid: uidSchema,
    value: z.string(),
    label: i18nMapSchema,
    order: z.number().int().optional(),
  })
  .strict();

export const formEngineCatalogSchema = z
  .object({
    id: z.string(),
    projectId: z.string(),
    componentId: z.string().nullable(),
    name: z.string(),
    description: z.string(),
    uid: uidSchema.nullable(),
    options: z.array(catalogOptionSchema),
    aliases: z.array(z.string()),
    editable: z.boolean(),
    title: z.string().nullable(),
    note: z.string().nullable(),
    createdAt: z.string(),
    updatedAt: z.string(),
  })
  .strict();

// ─── Service ─────────────────────────────────────────────────────────────────

export const formEngineServiceSchema = z
  .object({
    id: z.string(),
    projectId: z.string(),
    componentId: z.string().nullable(),
    name: z.string(),
    description: z.string(),
    sharedFields: z.array(fieldElementSchema),
    isDefault: z.boolean(),
    color: z.string().nullable(),
    icon: z.string().nullable(),
    tabLabel: z.string().nullable(),
    nameI18n: i18nMapSchema.nullable(),
    tabLabelI18n: i18nMapSchema.nullable(),
    descriptionI18n: i18nMapSchema.nullable(),
    formIds: z.array(z.string()),
    createdAt: z.string(),
    updatedAt: z.string(),
  })
  .strict();

// ─── Component ───────────────────────────────────────────────────────────────

export const formEngineComponentSchema = z
  .object({
    id: z.string(),
    projectId: z.string(),
    name: z.string(),
    description: z.string(),
    icon: z.string(),
    color: z.string(),
    commonFields: z.array(fieldElementSchema),
    createdAt: z.string(),
    updatedAt: z.string(),
  })
  .strict();

// ─── Project ─────────────────────────────────────────────────────────────────

export const formEngineProjectSchema = z
  .object({
    id: z.string(),
    name: z.string(),
    code: z.string(),
    description: z.string(),
    languages: z.array(z.string()),
    defaultLanguage: z.string(),
    activeComponentId: z.string().nullable(),
    createdAt: z.string(),
    updatedAt: z.string(),
  })
  .strict();

// ─── Package (the publish artifact) ──────────────────────────────────────────

export const formEnginePackageMetaSchema = z
  .object({
    version: z.string(),
    name: z.string(),
    generatedAt: z.string(),
    projectId: z.string(),
    formEngineVersion: z.string().optional(),
  })
  .strict();

export const packageServiceSchema = z
  .object({
    uid: z.string(),
    serviceKey: z.string(),
    name: z.string(),
    description: z.string().optional(),
    color: z.string().nullable().optional(),
    icon: z.string().nullable().optional(),
    tabLabel: z.string().nullable().optional(),
    forms: z.array(z.string()),
    sortOrder: z.number().int(),
  })
  .strict();

export const packageFormSchema = z
  .object({
    uid: uidSchema,
    formId: z.string(),
    name: z.string(),
    serviceKey: z.string().nullable().optional(),
    componentId: z.string().nullable().optional(),
    role: formEngineFormRoleSchema,
    schema: z.array(fieldElementSchema),
    commonFieldRefs: z.record(z.string()).optional(),
    commonFieldRefsUid: z.record(z.string()).optional(),
    fieldUidMap: z.record(z.string()).optional(),
  })
  .strict();

export const packageCatalogItemSchema = z
  .object({
    uid: uidSchema,
    value: z.string(),
    label: z.string(),
    lang: z.string(),
    order: z.number().int(),
  })
  .strict();

export const packageCatalogSchema = z
  .object({
    uid: uidSchema,
    code: z.string(),
    name: z.string().optional(),
    editable: z.boolean(),
    items: z.array(packageCatalogItemSchema),
    title: z.string().optional(),
    note: z.string().optional(),
  })
  .strict();

/** i18n[lang][namespace][scope] = nested translation object. */
export const packageI18nTreeSchema = z.record(
  z.record(z.record(z.unknown())),
);

export const packageWarningsSchema = z
  .object({
    duplicateFormIds: z.array(z.string()).optional(),
  })
  .strict();

/**
 * The canonical Form Engine package schema — the publish artifact.
 * This is the ONE canonical package schema in the repo (see the
 * reconciliation note above).
 */
export const formEnginePackageSchema = z
  .object({
    package: formEnginePackageMetaSchema,
    services: z.array(packageServiceSchema),
    forms: z.array(packageFormSchema),
    catalogs: z.array(packageCatalogSchema),
    i18n: packageI18nTreeSchema,
    _warnings: packageWarningsSchema.optional(),
  })
  .strict();

// ─── Versioning & undo ───────────────────────────────────────────────────────

export const formEngineFormVersionSchema = z
  .object({
    id: z.number().int(),
    formId: z.string(),
    version: z.number().int(),
    fields: z.array(fieldElementSchema),
    choiceLists: z.record(z.array(fieldOptionSchema)),
    changeSummary: z.record(z.unknown()).nullable(),
    notes: z.string(),
    savedAt: z.string(),
  })
  .strict();

export const formEngineFormUndoLogEntrySchema = z
  .object({
    id: z.number().int(),
    formId: z.string(),
    userId: z.string().nullable(),
    userName: z.string().nullable(),
    createdAt: z.string(),
    opType: z.string(),
    fieldUid: uidSchema.nullable(),
    beforeState: z.record(z.unknown()).nullable(),
    afterState: z.record(z.unknown()).nullable(),
    description: z.string(),
    isUndone: z.boolean(),
  })
  .strict();

// ─── Inferred type aliases ───────────────────────────────────────────────────
// `z.infer` aliases for the schemas above. Structurally compatible with the
// hand-written types in `../types/form-engine.ts`; prefer importing the named
// interfaces from there for hand-authored code, these for schema-derived code.

export type I18nMapSchemaType = z.infer<typeof i18nMapSchema>;
export type FieldValidatorsSchemaType = z.infer<typeof fieldValidatorsSchema>;
export type FieldOptionSchemaType = z.infer<typeof fieldOptionSchema>;
export type LeafFieldSchemaType = z.infer<typeof leafFieldSchema>;
export type SectionSentinelSchemaType = z.infer<typeof sectionSentinelSchema>;
export type FieldElementSchemaType = z.infer<typeof fieldElementSchema>;
export type WorkbenchFormSchemaType = z.infer<typeof workbenchFormSchema>;
export type FormEngineCatalogSchemaType = z.infer<typeof formEngineCatalogSchema>;
export type FormEngineServiceSchemaType = z.infer<typeof formEngineServiceSchema>;
export type FormEngineComponentSchemaType = z.infer<typeof formEngineComponentSchema>;
export type FormEngineProjectSchemaType = z.infer<typeof formEngineProjectSchema>;
export type FormEnginePackageSchemaType = z.infer<typeof formEnginePackageSchema>;
export type FormEngineFormVersionSchemaType = z.infer<typeof formEngineFormVersionSchema>;
export type FormEngineFormUndoLogEntrySchemaType = z.infer<
  typeof formEngineFormUndoLogEntrySchema
>;
