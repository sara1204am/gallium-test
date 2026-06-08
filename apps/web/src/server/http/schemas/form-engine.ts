// Form Engine — HTTP request schemas (Phase 2b).
//
// Per-endpoint input validation for the Form Engine Route Handlers (built in
// Phase 2c). Composed from the shared Zod building blocks in `@ga10/shared`
// (`fieldElementSchema`, `columnDefSchema`, `choiceListSchema`, …) so the wire
// contract and the authoring contract stay in lockstep.
//
// Convention (security.md / server-layer.md): every body schema is `.strict()`
// (reject unknown keys) and numbers/dates are coerced with `z.coerce`.

import {
  choiceListMetaEntrySchema,
  choiceListSchema,
  columnDefSchema,
  fieldElementSchema,
  fieldOptionSchema,
  formEngineFormRoleSchema,
  formPdfSettingsSchema,
  i18nMapSchema,
  workbenchFormStatusSchema,
} from '@ga10/shared';
import { z } from 'zod';

// ─── Shared primitives ───────────────────────────────────────────────────────

/** An id-or-uid path param: a row id (`wf_…`) or 8-char hex uid. */
export const idOrUidParamSchema = z.string().min(1).max(100);

const i18nNullable = i18nMapSchema.nullable();

// ─── Project ─────────────────────────────────────────────────────────────────

export const projectUpdateSchema = z
  .object({
    name: z.string().min(1).max(255).optional(),
    code: z.string().max(50).optional(),
    description: z.string().max(5000).optional(),
    languages: z.array(z.string().min(2).max(10)).min(1).optional(),
    defaultLanguage: z.string().min(2).max(10).optional(),
  })
  .strict();

export const setActiveComponentSchema = z
  .object({ componentId: z.string().min(1).max(50).nullable() })
  .strict();

// ─── Component ───────────────────────────────────────────────────────────────

export const componentCreateSchema = z
  .object({
    name: z.string().min(1).max(255),
    description: z.string().max(5000).default(''),
    icon: z.string().max(100).default(''),
    color: z.string().max(20).default(''),
  })
  .strict();

export const componentUpdateSchema = z
  .object({
    name: z.string().min(1).max(255).optional(),
    description: z.string().max(5000).optional(),
    icon: z.string().max(100).optional(),
    color: z.string().max(20).optional(),
    active: z.boolean().optional(),
    commonFields: z.array(fieldElementSchema).optional(),
  })
  .strict();

// ─── Service ─────────────────────────────────────────────────────────────────

export const serviceCreateSchema = z
  .object({
    name: z.string().min(1).max(255),
    description: z.string().max(5000).default(''),
    componentId: z.string().min(1).max(50).nullable().optional(),
    isDefault: z.boolean().optional(),
    color: z.string().max(20).nullable().optional(),
    icon: z.string().max(100).nullable().optional(),
    tabLabel: z.string().max(100).nullable().optional(),
  })
  .strict();

export const serviceUpdateSchema = z
  .object({
    name: z.string().min(1).max(255).nullable().optional(),
    description: z.string().max(5000).nullable().optional(),
    isDefault: z.boolean().optional(),
    color: z.string().max(20).nullable().optional(),
    icon: z.string().max(100).nullable().optional(),
    tabLabel: z.string().max(100).nullable().optional(),
    nameI18n: i18nNullable.optional(),
    tabLabelI18n: i18nNullable.optional(),
    descriptionI18n: i18nNullable.optional(),
  })
  .strict();

/** PUT /services/:id/forms — replace the N:N matrix. */
export const serviceFormsSchema = z
  .object({ formIds: z.array(z.string().min(1).max(50)) })
  .strict();

// ─── WorkbenchForm ───────────────────────────────────────────────────────────

export const workbenchFormCreateSchema = z
  .object({
    componentId: z.string().min(1).max(50).nullable().optional(),
    formId: z.string().max(100).optional(),
    title: z.string().max(255).optional(),
    titleI18n: i18nMapSchema.optional(),
    fileName: z.string().max(255).optional(),
    fileSize: z.coerce.number().int().nonnegative().optional(),
    fileType: z.string().max(100).optional(),
    fileKey: z.string().max(255).nullable().optional(),
    status: workbenchFormStatusSchema.optional(),
    serviceGroup: z.string().max(100).nullable().optional(),
    schema: z.array(fieldElementSchema).optional(),
    choiceLists: z.record(choiceListSchema).optional(),
    choiceListMeta: z.record(choiceListMetaEntrySchema).optional(),
    columns: z.array(columnDefSchema).optional(),
    role: formEngineFormRoleSchema.optional(),
    pdfSettings: formPdfSettingsSchema.nullable().optional(),
    note: z.string().max(5000).nullable().optional(),
  })
  .strict();

/**
 * PATCH autosave. Every key is optional — only the present keys are persisted.
 * The repository stamps field/option uids and propagates common-fields edits.
 */
export const workbenchFormAutosaveSchema = z
  .object({
    formId: z.string().max(100).optional(),
    title: z.string().max(255).optional(),
    titleI18n: i18nNullable.optional(),
    fileKey: z.string().max(255).nullable().optional(),
    status: workbenchFormStatusSchema.optional(),
    serviceGroup: z.string().max(100).nullable().optional(),
    schema: z.array(fieldElementSchema).optional(),
    choiceLists: z.record(choiceListSchema).optional(),
    choiceListMeta: z.record(choiceListMetaEntrySchema).optional(),
    columns: z.array(columnDefSchema).optional(),
    detectedType: z.string().max(50).nullable().optional(),
    detectedLanguages: z.array(z.string().min(2).max(10)).optional(),
    confidence: z.number().nullable().optional(),
    analyzeError: z.string().max(5000).nullable().optional(),
    componentId: z.string().min(1).max(50).nullable().optional(),
    role: formEngineFormRoleSchema.optional(),
    pdfSettings: formPdfSettingsSchema.nullable().optional(),
    note: z.string().max(5000).nullable().optional(),
  })
  .strict();

// ─── Versions ────────────────────────────────────────────────────────────────

export const snapshotFormSchema = z
  .object({
    notes: z.string().max(2000).optional(),
    label: z.string().max(255).nullable().optional(),
  })
  .strict();

export const versionParamSchema = z.coerce.number().int().positive();

// ─── FE Catalogs ─────────────────────────────────────────────────────────────

/** An authoring catalog option (`catalog.feOptions[]`). Label may be i18n. */
const catalogOptionInputSchema = z
  .object({
    value: z.string().min(1),
    label: z.union([z.string(), i18nMapSchema]),
    uid: fieldOptionSchema.shape.uid,
    score: z.number().optional(),
  })
  .passthrough();

export const feCatalogCreateSchema = z
  .object({
    name: z.string().min(1).max(255),
    description: z.string().max(5000).default(''),
    options: z.array(catalogOptionInputSchema).default([]),
    componentId: z.string().min(1).max(50).nullable().optional(),
    aliases: z.array(z.string()).default([]),
    title: z.string().max(255).nullable().optional(),
    note: z.string().max(5000).nullable().optional(),
  })
  .strict();

export const feCatalogUpdateSchema = z
  .object({
    name: z.string().min(1).max(255).nullable().optional(),
    description: z.string().max(5000).nullable().optional(),
    options: z.array(catalogOptionInputSchema).optional(),
    aliases: z.array(z.string()).optional(),
    editable: z.boolean().optional(),
    title: z.string().max(255).nullable().optional(),
    note: z.string().max(5000).nullable().optional(),
  })
  .strict();

// ─── Templates ───────────────────────────────────────────────────────────────

export const templateCreateSchema = z
  .object({
    name: z.string().min(1).max(255),
    slug: z
      .string()
      .min(1)
      .max(100)
      .regex(/^[a-z0-9_-]+$/, 'Lowercase letters, numbers, hyphens, underscores only'),
    description: z.string().max(5000).nullable().optional(),
    categoryId: z.string().min(1).max(50).nullable().optional(),
    fields: z.array(fieldElementSchema).optional(),
    catalogs: z.record(choiceListSchema).optional(),
    columns: z.array(columnDefSchema).optional(),
  })
  .strict();

export const seedFromTemplateSchema = z
  .object({ componentId: z.string().min(1).max(50).nullable().optional() })
  .strict();

// ─── Runtime resolve / submit / draft ────────────────────────────────────────

export const resolveQuerySchema = z
  .object({
    recordId: z.string().min(1).max(50).nullable().optional(),
    recordModel: z.string().min(1).max(50).nullable().optional(),
  })
  .strict();

export const submitFormSchema = z
  .object({
    formId: z.string().min(1).max(50),
    values: z.record(z.unknown()),
    recordId: z.string().min(1).max(50).nullable().optional(),
    recordModel: z.string().min(1).max(50).nullable().optional(),
    // Public-form CAPTCHA token; verified upstream in the route handler.
    turnstileToken: z.string().max(4096).nullable().optional(),
  })
  .strict();

export const saveDraftSchema = z
  .object({
    formId: z.string().min(1).max(50),
    values: z.record(z.unknown()),
    recordId: z.string().min(1).max(50).nullable().optional(),
    recordModel: z.string().min(1).max(50).nullable().optional(),
  })
  .strict();

// ─── Inferred input types ─────────────────────────────────────────────────────

export type ProjectUpdateInput = z.infer<typeof projectUpdateSchema>;
export type ComponentCreateInput = z.infer<typeof componentCreateSchema>;
export type ComponentUpdateInput = z.infer<typeof componentUpdateSchema>;
export type ServiceCreateInput = z.infer<typeof serviceCreateSchema>;
export type ServiceUpdateInput = z.infer<typeof serviceUpdateSchema>;
export type WorkbenchFormCreateInput = z.infer<typeof workbenchFormCreateSchema>;
export type WorkbenchFormAutosaveInput = z.infer<typeof workbenchFormAutosaveSchema>;
export type FeCatalogCreateInput = z.infer<typeof feCatalogCreateSchema>;
export type FeCatalogUpdateInput = z.infer<typeof feCatalogUpdateSchema>;
export type TemplateCreateInput = z.infer<typeof templateCreateSchema>;
export type SubmitFormInput = z.infer<typeof submitFormSchema>;
export type SaveDraftInput = z.infer<typeof saveDraftSchema>;
