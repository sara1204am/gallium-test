import { z } from 'zod';

export const consentListQuerySchema = z.object({
  cursor: z.string().optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
});

export const consentCreateSchema = z
  .object({
    versionId: z.string().min(1).max(50),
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
    subjectId: z.string().uuid(),
    model: z.string().min(1).max(50),
    translationId: z.string().uuid(),
  })
  .strict();

export const acceptanceListQuerySchema = z.object({
  cursor: z.string().optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
});
