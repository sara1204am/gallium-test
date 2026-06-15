// Form Engine — shared Zod schemas (Phase 2a rebuild).
//
// Client and server share these: the React editor validates with them via
// @hookform/resolvers, the Route Handlers parse request bodies with them, and
// the publish pipeline validates the artifact against `formEnginePackageSchema`.
//
// Every schema here mirrors a type in `../types/form-engine.ts`. The exported
// `*Type` aliases are `z.infer` of the schemas and are structurally compatible
// with the hand-written types there — both files are kept in lockstep.
//
// ───────────────────────────────────────────────────────────────────────────
// `.ga10form` RECONCILIATION DECISION (package vs marketplace envelope)
// ───────────────────────────────────────────────────────────────────────────
// The name `.ga10form` is used for TWO genuinely different artifacts:
//
//   1. The marketplace `.ga10form` — `ga10formSchema` in
//      `apps/web/src/server/http/schemas/marketplace.ts`. A SINGLE-FORM
//      transfer envelope: `{ schemaVersion: 1, listing, form, fieldConfigs[] }`.
//      It moves one `form_definition` between Gallium instances.
//
//   2. The Form Engine PACKAGE (this file, `formEnginePackageSchema`) — a
//      MULTI-form publish artifact: `{ package, services[], forms[],
//      catalogs[], i18n }`. The output of "Publish to runtime".
//
// DECISION: KEPT SEPARATE, one canonical home per artifact. The Form Engine
// PACKAGE schema is canonical and lives ONLY here — there is exactly one
// package schema in the repo. The marketplace single-form envelope stays in
// `marketplace.ts`; it is a different concern (one form, not a package).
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
  // Tier-2 authoring types pulled forward from the zn45 roadmap (D-09).
  'map',
  'slider',
  'autocomplete',
  'masked-text',
  'select-input',
  'multiple-upload',
  'time',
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
    deprecated: z.boolean().optional(),
    deprecatedAt: z.string().optional(),
    deprecatedReason: z.string().optional(),
    score: z.number().optional(),
  })
  .strict();

export const fieldTranslationsSchema = z.record(
  z
    .object({
      label: z.string().optional(),
      placeholder: z.string().optional(),
      helpText: z.string().optional(),
      validationMessages: z.record(z.string()).optional(),
    })
    .strict(),
);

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
    deprecated: z.boolean().optional(),
    deprecatedAt: z.string().optional(),
    deprecatedReason: z.string().optional(),
    translations: fieldTranslationsSchema.optional(),
    dependsOn: z
      .object({ field: z.string(), via: z.string().optional() })
      .strict()
      .optional(),
    pdf: z.object({ hidden: z.boolean().optional() }).strict().optional(),
    /**
     * Extra per-type settings authored via the Settings tab (placeholder, mask,
     * rows, requireUpper, …). Open-shaped — keys come from the per-type config
     * tables in the editor.
     */
    settings: z.record(z.unknown()).optional(),
    /** Per-field label cosmetics authored via the Style tab. */
    style: z
      .object({
        labelWeight: z.enum(['regular', 'medium', 'bold']).optional(),
        labelCase: z.enum(['normal', 'upper', 'small-caps']).optional(),
        labelColor: z
          .enum(['default', 'muted', 'accent', 'success', 'warning', 'danger'])
          .optional(),
        labelIcon: z.string().optional(),
      })
      .strict()
      .optional(),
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
// Authoring layout containers (recursive nesting, R11). Their child slots hold
// `fieldElementSchema` (leaves, sections, or nested containers), so autosave +
// publish validation accept a nested authoring schema. `z.lazy` breaks the
// self-reference. See `AuthoringContainer` in ../types/form-engine.ts.
const containerSlotSchema: z.ZodTypeAny = z.lazy(() => z.array(fieldElementSchema));

// Containers may carry a server-stamped `uid` (the uid pass treats every
// non-title node as identity-bearing), so `uid` is tolerated on every container.
export const authoringContainerSchema: z.ZodTypeAny = z.lazy(() =>
  z.union([
    z
      .object({ type: z.literal('row'), uid: uidSchema.optional(), fields: containerSlotSchema, className: z.string().optional() })
      .strict(),
    z
      .object({
        type: z.literal('column'),
        uid: uidSchema.optional(),
        columns: z.array(
          z.object({ fields: containerSlotSchema, className: z.string().optional() }).strict(),
        ),
        className: z.string().optional(),
      })
      .strict(),
    z
      .object({
        type: z.literal('accordion'),
        uid: uidSchema.optional(),
        items: z.array(z.object({ header: z.string(), fields: containerSlotSchema }).strict()),
        multiple: z.boolean().optional(),
      })
      .strict(),
    z
      .object({
        type: z.literal('tabs'),
        uid: uidSchema.optional(),
        tabs: z.array(
          z.object({ key: z.string(), header: z.string(), fields: containerSlotSchema }).strict(),
        ),
      })
      .strict(),
    z
      .object({
        type: z.literal('wizard'),
        uid: uidSchema.optional(),
        steps: z.array(
          z.object({ key: z.string(), label: z.string(), fields: containerSlotSchema }).strict(),
        ),
        validateOnNext: z.boolean().optional(),
      })
      .strict(),
  ]),
);

/** One entry in a form's authoring `schema[]` — leaf, section, or container. */
export const fieldElementSchema: z.ZodTypeAny = z.lazy(() =>
  z.union([sectionSentinelSchema, leafFieldSchema, authoringContainerSchema]),
);

// ─── Table columns & choice lists ────────────────────────────────────────────

export const columnTypeSchema = z.enum(['text', 'number', 'date', 'boolean', 'select']);

export const columnDefSchema = z
  .object({
    id: z.string().min(1),
    name: z.string().min(1).max(120),
    type: columnTypeSchema,
    linkedFieldKeys: z.array(z.string()),
  })
  .strict();

/** Back-compat alias for `columnDefSchema` (master called it tableColumnDef). */
export const tableColumnDefSchema = columnDefSchema;

export const choiceListMetaEntrySchema = z
  .object({
    uid: uidSchema.optional(),
    backfilled: z.boolean().optional(),
    type: z.string().optional(),
    catalogId: z.string().optional(),
  })
  .strict();

/** A single inline choice list. */
export const choiceListSchema = z.array(fieldOptionSchema);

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

export const formPdfSettingsSchema = z
  .object({
    logoPath: z.string().optional(),
    headerTitle: z.string().optional(),
    footerNote: z.string().optional(),
    pageSize: z.string().optional(),
    orientation: z.enum(['portrait', 'landscape']).optional(),
  })
  .strict();

export const workbenchFormSchema = z
  .object({
    id: z.string(),
    projectId: z.string(),
    componentId: z.string().nullable(),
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
    schema: z.array(fieldElementSchema),
    columns: z.array(columnDefSchema),
    choiceLists: z.record(choiceListSchema),
    choiceListMeta: z.record(choiceListMetaEntrySchema),
    detectedType: z.string().nullable(),
    detectedLanguages: z.array(z.string()).nullable(),
    confidence: z.number().nullable(),
    fieldCount: z.number().int().nonnegative(),
    analyzeError: z.string().nullable(),
    role: formEngineFormRoleSchema,
    pdfSettings: formPdfSettingsSchema.nullable(),
    currentVersion: z.number().int().nonnegative(),
    reviewerApproved: z.boolean(),
    reviewerApprovedAt: z.string().nullable(),
    reviewerApprovedBy: z.string().nullable(),
    note: z.string().nullable(),
    softDelete: z.boolean(),
    createdAt: z.string(),
    updatedAt: z.number(),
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
    isDefault: z.boolean(),
    color: z.string().nullable(),
    icon: z.string().nullable(),
    tabLabel: z.string().nullable(),
    nameI18n: i18nMapSchema.nullable(),
    tabLabelI18n: i18nMapSchema.nullable(),
    descriptionI18n: i18nMapSchema.nullable(),
    formIds: z.array(z.string()),
    createdAt: z.string(),
    updatedAt: z.number(),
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
    active: z.boolean(),
    createdAt: z.string(),
    updatedAt: z.number(),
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
    updatedAt: z.number(),
  })
  .strict();

// ─── Versioning & undo ───────────────────────────────────────────────────────

export const formEngineFormVersionSchema = z
  .object({
    id: z.string(),
    formId: z.string(),
    version: z.number().int(),
    schema: z.array(fieldElementSchema),
    columns: z.array(columnDefSchema),
    choiceLists: z.record(choiceListSchema),
    label: z.string().nullable(),
    notes: z.string(),
    changeSummary: z.record(z.unknown()).nullable(),
    createdAt: z.string(),
    createdBy: z.string().nullable(),
  })
  .strict();

export const formEngineFormUndoLogEntrySchema = z
  .object({
    id: z.string(),
    formId: z.string(),
    userId: z.string().nullable(),
    userName: z.string().nullable(),
    opType: z.string(),
    fieldUid: uidSchema.nullable(),
    beforeState: z.record(z.unknown()).nullable(),
    afterState: z.record(z.unknown()).nullable(),
    description: z.string(),
    isUndone: z.boolean(),
    createdAt: z.string(),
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
 * The canonical Form Engine package schema — the publish artifact. This is the
 * ONE canonical package schema in the repo (see the reconciliation note above).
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

// ─── Inferred type aliases ───────────────────────────────────────────────────
// `z.infer` aliases for the schemas above. Structurally compatible with the
// hand-written types in `../types/form-engine.ts`; prefer importing the named
// interfaces from there for hand-authored code, these for schema-derived code.

export type I18nMapSchemaType = z.infer<typeof i18nMapSchema>;
export type FieldValidatorsSchemaType = z.infer<typeof fieldValidatorsSchema>;
export type FieldOptionSchemaType = z.infer<typeof fieldOptionSchema>;
export type FieldTranslationsSchemaType = z.infer<typeof fieldTranslationsSchema>;
export type LeafFieldSchemaType = z.infer<typeof leafFieldSchema>;
export type SectionSentinelSchemaType = z.infer<typeof sectionSentinelSchema>;
export type FieldElementSchemaType = z.infer<typeof fieldElementSchema>;
export type ColumnDefSchemaType = z.infer<typeof columnDefSchema>;
export type ChoiceListMetaEntrySchemaType = z.infer<typeof choiceListMetaEntrySchema>;
export type WorkbenchFormSchemaType = z.infer<typeof workbenchFormSchema>;
export type FormEngineServiceSchemaType = z.infer<typeof formEngineServiceSchema>;
export type FormEngineComponentSchemaType = z.infer<typeof formEngineComponentSchema>;
export type FormEngineProjectSchemaType = z.infer<typeof formEngineProjectSchema>;
export type FormEnginePackageSchemaType = z.infer<typeof formEnginePackageSchema>;
export type FormEngineFormVersionSchemaType = z.infer<typeof formEngineFormVersionSchema>;
export type FormEngineFormUndoLogEntrySchemaType = z.infer<
  typeof formEngineFormUndoLogEntrySchema
>;
