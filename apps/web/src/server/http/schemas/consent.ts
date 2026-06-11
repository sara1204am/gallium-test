import { z } from 'zod';

export const consentAudienceSchema = z.enum(['staff', 'subject']);
export const subjectTypeSchema = z.enum(['user', 'beneficiary']);

export const consentListQuerySchema = z.object({
  audience: consentAudienceSchema.optional(),
  cursor: z.string().optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
});

export const consentCreateSchema = z
  .object({
    versionId: z.string().min(1).max(50),
    audience: consentAudienceSchema,
    expiresAt: z.string().datetime().nullable().optional(),
  })
  .strict();

export const consentActivateSchema = z
  .object({
    isActive: z.boolean(),
  })
  .strict();

export const translationUpsertSchema = z
  .object({
    lang: z.string().min(2).max(10),
    defaultLang: z.boolean().default(false),
    title: z.string().min(1).max(200),
    content: z.string().min(1),
  })
  .strict();

export const acceptanceCreateSchema = z
  .object({
    subjectType: subjectTypeSchema,
    subjectId: z.string().uuid(),
    translationId: z.string().uuid(),
  })
  .strict();

export const acceptanceListQuerySchema = z.object({
  subjectType: subjectTypeSchema.optional(),
  dateFrom: z.string().datetime().optional(),
  dateTo: z.string().datetime().optional(),
  search: z.string().optional(),
  cursor: z.string().optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
});

// AI endpoints
export const aiDraftSchema = z
  .object({
    prompt: z.string().min(10).max(2000),
    lang: z.string().min(2).max(10),
  })
  .strict();

export const aiImproveSchema = z
  .object({
    content: z.string().min(10),
    lang: z.string().min(2).max(10),
  })
  .strict();

export const aiAuditSchema = z
  .object({
    content: z.string().min(10),
  })
  .strict();

export const aiTranslateSchema = z
  .object({
    content: z.string().min(1),
    sourceLang: z.string().min(2).max(10),
    targetLang: z.string().min(2).max(10),
  })
  .strict();
