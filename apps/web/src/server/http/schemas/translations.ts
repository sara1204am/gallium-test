/**
 * Zod schemas for /api/translations/* — Phase 2.
 *
 * Strict objects (`.strict()`) so we surface typos in payloads. All inferred
 * types are exported so route handlers and the client API share the contract.
 */
import { z } from 'zod';

export const ChangeTypeEnum = z.enum([
  'CREATE',
  'UPDATE',
  'DELETE',
  'IMPORT',
  'AI_GENERATED',
  'REVERT',
  'PUBLISH',
  'RESTORE',
]);

export const ValueStatusEnum = z.enum(['DRAFT', 'PUBLISHED']);

const KEY_PATH = z
  .string()
  .min(1)
  .max(500)
  .regex(/^[a-zA-Z0-9._-]+$/, 'keypath_invalid');
const KEY_CODE = z.string().min(1).max(255);
const LANG_CODE = z.string().min(2).max(5);

const KeyValuePayload = z
  .object({
    value: z.string(),
    isAiGenerated: z.boolean().optional(),
    aiConfidence: z.number().min(0).max(1).nullable().optional(),
    aiModel: z.string().max(64).nullable().optional(),
    needsReview: z.boolean().optional(),
  })
  .strict();

// ─── Keys ────────────────────────────────────────────────────────────────────

export const ListKeysQuery = z
  .object({
    page: z.coerce.number().int().min(1).max(10_000).default(1),
    pageSize: z.coerce.number().int().min(1).max(2000).default(25),
    search: z.string().max(200).optional(),
    namespace: z.string().max(200).optional(),
    status: z.enum(['all', 'Complete', 'Incomplete', 'Draft', 'Orphaned']).optional(),
    missingLang: z.string().max(5).optional(),
    orphaned: z.coerce.boolean().optional(),
    needsReview: z.coerce.boolean().optional(),
    needsReviewLang: z.string().max(5).optional(),
  })
  .strict();
export type ListKeysQueryInput = z.infer<typeof ListKeysQuery>;

export const CreateKeyBody = z
  .object({
    keyPath: KEY_PATH,
    code: KEY_CODE.optional(),
    description: z.string().max(2000).nullable().optional(),
    isShared: z.boolean().optional(),
    groupId: z.string().max(50).nullable().optional(),
    values: z.record(LANG_CODE, KeyValuePayload),
  })
  .strict();
export type CreateKeyInput = z.infer<typeof CreateKeyBody>;

export const UpdateKeyBody = z
  .object({
    keyPath: KEY_PATH.optional(),
    code: KEY_CODE.optional(),
    description: z.string().max(2000).nullable().optional(),
    isShared: z.boolean().optional(),
    groupId: z.string().max(50).nullable().optional(),
    values: z.record(LANG_CODE, KeyValuePayload).optional(),
  })
  .strict();
export type UpdateKeyInput = z.infer<typeof UpdateKeyBody>;

export const BulkDeleteBody = z
  .object({ ids: z.array(z.string().min(1).max(50)).min(1).max(500) })
  .strict();

export const CheckUniqueQuery = z
  .object({
    keyPath: KEY_PATH.optional(),
    code: KEY_CODE.optional(),
    excludeId: z.string().max(50).optional(),
  })
  .strict()
  .refine((d) => d.keyPath || d.code, { message: 'keyPath_or_code_required' });

// ─── Languages ───────────────────────────────────────────────────────────────

export const AddLanguageBody = z
  .object({
    code: LANG_CODE,
    name: z.string().min(1).max(100),
    flag: z.string().max(10).nullable().optional(),
    isActive: z.boolean().optional(),
  })
  .strict();

export const PatchLanguageBody = z
  .object({
    isActive: z.boolean().optional(),
    name: z.string().min(1).max(100).optional(),
    flag: z.string().max(10).nullable().optional(),
  })
  .strict();

// ─── Versions ────────────────────────────────────────────────────────────────

export const PublishBody = z
  .object({ label: z.string().max(255).nullable().optional() })
  .strict();

// ─── History ─────────────────────────────────────────────────────────────────

export const ListHistoryQuery = z
  .object({
    page: z.coerce.number().int().min(1).max(10_000).default(1),
    pageSize: z.coerce.number().int().min(1).max(200).default(50),
    keyId: z.string().max(50).optional(),
    languageCode: LANG_CODE.optional(),
    changeType: ChangeTypeEnum.optional(),
    dateFrom: z.string().datetime().optional(),
    dateTo: z.string().datetime().optional(),
  })
  .strict();

// ─── Import / Export ─────────────────────────────────────────────────────────

export const ImportConfirmBody = z
  .object({
    files: z
      .array(
        z
          .object({
            lang: LANG_CODE,
            json: z.unknown(),
          })
          .strict(),
      )
      .min(1)
      .max(20),
    apply: z
      .object({
        newKeys: z.boolean(),
        modified: z.boolean(),
      })
      .strict(),
  })
  .strict();

export const ExportQuery = z
  .object({
    status: z.enum(['draft', 'published']).default('published'),
    format: z.enum(['single', 'zip']).default('zip'),
    lang: LANG_CODE.optional(),
  })
  .strict();

// ─── Shared groups ───────────────────────────────────────────────────────────

export const CreateGroupBody = z
  .object({
    name: z.string().min(1).max(255),
    description: z.string().max(2000).nullable().optional(),
  })
  .strict();

export const PatchGroupBody = z
  .object({
    name: z.string().min(1).max(255).optional(),
    description: z.string().max(2000).nullable().optional(),
  })
  .strict();

export const AssignKeysBody = z
  .object({
    keyIds: z.array(z.string().min(1).max(50)).min(1).max(500),
    groupId: z.string().max(50).nullable(),
  })
  .strict();

// ─── Settings ────────────────────────────────────────────────────────────────

export const UpdateSettingsBody = z
  .object({
    appContext: z.string().max(8000).nullable().optional(),
    aiModel: z.string().max(64).optional(),
    appPreviewUrl: z.string().max(500).nullable().optional(),
    previewQueryParam: z.string().max(50).optional(),
  })
  .strict();

// ─── AI (Phase 3) ────────────────────────────────────────────────────────────

const KeyIdSchema = z.string().min(1).max(50);
const LangCodeSchema = z.string().min(2).max(16);

export const AiGenerateOneBody = z
  .object({ keyId: KeyIdSchema, targetLang: LangCodeSchema })
  .strict();

export const AiGenerateBatchBody = z
  .object({
    keyIds: z.array(KeyIdSchema).min(1).max(2000),
    targetLangs: z.array(LangCodeSchema).min(1).max(32),
  })
  .strict();

export const AiSuggestBody = AiGenerateOneBody;

export const AiValidateBody = z.object({ keyId: KeyIdSchema }).strict();

export const AiMergeSuggestBody = z
  .object({
    incoming: z
      .array(
        z.object({
          keyPath: z.string().min(1).max(500),
          value: z.string().max(4000),
        }),
      )
      .min(1)
      .max(500),
  })
  .strict();

export const AiSuggestDescriptionBody = z
  .object({
    keyPath: z.string().min(1).max(500),
    value: z.string().min(1).max(4000),
  })
  .strict();

export const AiSuggestNamespaceBody = AiSuggestDescriptionBody;

export const AiCheckToneParams = z.object({ lang: LangCodeSchema }).strict();

export const AiBulkReviewApplyBody = z
  .object({ approvedIds: z.array(z.string().min(1).max(100)).min(1).max(5000) })
  .strict();

// ─── Glossary (Phase 4) ──────────────────────────────────────────────────────

const GlossaryTermSchema = z.string().min(1).max(255);
const GlossaryTranslationsSchema = z.record(LangCodeSchema, z.string().max(500));

export const CreateGlossaryEntryBody = z
  .object({
    term: GlossaryTermSchema,
    description: z.string().max(2000).nullable().optional(),
    isMandatory: z.boolean().optional(),
    translations: GlossaryTranslationsSchema.optional(),
  })
  .strict();

export const UpdateGlossaryEntryBody = z
  .object({
    term: GlossaryTermSchema.optional(),
    description: z.string().max(2000).nullable().optional(),
    isMandatory: z.boolean().optional(),
    translations: GlossaryTranslationsSchema.optional(),
  })
  .strict();

export const GlossaryEnforcementBody = z
  .object({
    value: z.string().max(4000),
    lang: LangCodeSchema,
  })
  .strict();

// ─── AI Reports (Phase 4) ────────────────────────────────────────────────────

export const RunAiReportParams = z
  .object({
    checkType: z.string().min(1).max(50).regex(/^[a-z]+(?::[a-z]{2,5})?$/),
  })
  .strict();
