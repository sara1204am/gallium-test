// Zod schemas for the /api/admin/forms/[entity] surface.
// The DSL expressions are validated structurally here (length, presence) and
// then parsed by `@ga10/shared/dsl` in the service to confirm they are
// well-formed and only reference allowlisted constructs.
import { z } from 'zod';

const FIELD_NAME = z.string().min(1).max(100).regex(/^[a-zA-Z_][a-zA-Z0-9_]*$/, 'invalid_field_name');

// ─── Field schema (mirrors @ga10/shared FormField, kept inline for strictness) ───
const formFieldSchema = z
  .object({
    name: FIELD_NAME,
    type: z.string().min(1).max(50),
    label: z.string().max(200).optional(),
    help: z.string().max(1000).optional(),
    placeholder: z.string().max(200).optional(),
    required: z.boolean().optional(),
    defaultValue: z.unknown().optional(),
    formCode: z.string().max(100).optional(),
    options: z
      .array(z.object({ value: z.string(), label: z.string() }))
      .optional(),
    catalog: z
      .object({
        catalog: z.string().min(1).max(100),
        dependsOn: z.array(z.string()).optional(),
        filter: z.record(z.string()).optional(),
      })
      .optional(),
    validators: z
      .array(z.object({ kind: z.string().min(1), args: z.record(z.unknown()).optional() }))
      .optional(),
    ui: z.record(z.unknown()).optional(),
  })
  .strict();

// ─── PATCH /api/admin/forms/[entity] ─────────────────────────────────────────
export const updateFormSchema = z
  .object({
    name: z.string().min(1).max(150).optional(),
    description: z.string().max(2000).optional(),
    fields: z.array(formFieldSchema).min(1).max(200),
  })
  .strict();
export type UpdateFormInput = z.infer<typeof updateFormSchema>;

// ─── PUT /api/admin/forms/[entity]/fields/[field]/config ─────────────────────

const calcSchema = z
  .object({
    expr: z.string().min(1).max(500),
    watches: z.array(FIELD_NAME).max(20),
    readOnly: z.boolean(),
  })
  .strict();

const validationSpecSchema = z
  .object({
    when: z.enum(['change', 'blur', 'submit']),
    expr: z.string().min(1).max(500),
    message: z.string().min(1).max(300),
    severity: z.enum(['error', 'warning']),
    i18nMessageKey: z.string().max(200).optional(),
  })
  .strict();

const dependencySchema = z
  .object({
    showWhen: z.string().min(1).max(500).optional(),
    disableWhen: z.string().min(1).max(500).optional(),
    requireWhen: z.string().min(1).max(500).optional(),
  })
  .strict();

const formatSchema = z
  .object({
    kind: z.enum(['number', 'currency', 'date', 'phone', 'percentage']),
    locale: z.string().max(20).optional(),
    options: z.record(z.unknown()).optional(),
  })
  .strict();

const maskSchema = z
  .object({
    pattern: z.string().min(1).max(100),
    stripOnSubmit: z.boolean(),
  })
  .strict();

const enrichmentSchema = z
  .object({
    source: z.string().min(1).max(100),
    path: z.string().min(1).max(200),
    trigger: z.enum(['blur', 'manual']),
    watchField: FIELD_NAME,
  })
  .strict();

const privacySchema = z
  .object({
    displayMode: z.enum(['mask', 'redact', 'omit']),
    viewRoles: z.array(z.string().max(50)).max(20),
    editRoles: z.array(z.string().max(50)).max(20),
  })
  .strict();

const permissionsSchema = z
  .object({
    readRoles: z.array(z.string().max(50)).max(20),
    writeRoles: z.array(z.string().max(50)).max(20),
  })
  .strict();

const suggestionBlockSchema = z
  .object({
    enabled: z.boolean(),
    maxSuggestions: z.number().int().min(1).max(10),
    module: z.string().max(100).optional(),
  })
  .strict();

const explanationSchema = z
  .object({
    auto: z.boolean(),
    text: z.string().max(2000).optional(),
    language: z.string().max(10).optional(),
  })
  .strict();

export const fieldBlocksSchema = z
  .object({
    calc: calcSchema.optional(),
    validation: z.array(validationSpecSchema).max(20).optional(),
    dependencyRule: dependencySchema.optional(),
    format: formatSchema.optional(),
    mask: maskSchema.optional(),
    enrichment: enrichmentSchema.optional(),
    privacy: privacySchema.optional(),
    permissions: permissionsSchema.optional(),
    suggestion: suggestionBlockSchema.optional(),
    explanation: explanationSchema.optional(),
  })
  .strict();
export type FieldBlocksInput = z.infer<typeof fieldBlocksSchema>;

export const saveFieldConfigSchema = z
  .object({
    blocks: fieldBlocksSchema,
    nl: z.record(z.object({
      label: z.string().max(200).optional(),
      help: z.string().max(1000).optional(),
      placeholder: z.string().max(200).optional(),
    })).optional(),
    meta: z.record(z.unknown()).optional(),
  })
  .strict();
export type SaveFieldConfigInput = z.infer<typeof saveFieldConfigSchema>;

// ─── POST /api/admin/forms/[entity]/fields/[field]/suggest ──────────────────
export const suggestBlockSchema = z
  .object({
    block: z.enum(['calc', 'validation', 'dependencyRule']),
    intent: z.string().max(500).optional(),
    language: z.string().max(10).optional(),
  })
  .strict();
export type SuggestBlockInput = z.infer<typeof suggestBlockSchema>;

// ─── POST /api/admin/forms/[entity]/fields/[field]/generate-tests ───────────
export const generateTestsSchema = z
  .object({
    language: z.string().max(10).optional(),
  })
  .strict();
export type GenerateTestsInput = z.infer<typeof generateTestsSchema>;

// ─── POST /api/admin/forms/[entity]/fields/[field]/explain ──────────────────
export const generateExplainSchema = z
  .object({
    language: z.string().max(10).optional(),
  })
  .strict();
export type GenerateExplainInput = z.infer<typeof generateExplainSchema>;

// ─── POST /api/admin/forms/[entity]/versions/[version]/rollback ─────────────
export const rollbackParamsSchema = z.object({
  version: z.coerce.number().int().positive().max(100000),
});
