import { z } from 'zod';

const SUPPORTED_LOCALES = ['en', 'es', 'fr', 'pt', 'de', 'it', 'ar'] as const;

export const translateInputSchema = z
  .object({
    key: z.string().min(1).max(200),
    text: z.string().min(1).max(4000),
    targetLocales: z
      .array(z.enum(SUPPORTED_LOCALES))
      .min(1)
      .max(6),
  })
  .strict();

export type TranslateInput = z.infer<typeof translateInputSchema>;

export const autoSuggestInputSchema = z
  .object({
    fieldKey: z.string().min(1).max(100),
    fieldLabel: z.string().max(150).optional(),
    fieldType: z.string().min(1).max(50),
    currentValue: z.string().max(4000).optional(),
    context: z.record(z.string(), z.unknown()).optional(),
    recentValues: z.array(z.string().max(2000)).max(20).optional(),
    language: z
      .string()
      .regex(/^[a-zA-Z]{2,3}(-[a-zA-Z]{2,4})?$/, 'expected BCP-47 tag')
      .optional(),
  })
  .strict();

export const explainInputSchema = z
  .object({
    entityType: z.string().min(1).max(50),
    fields: z.record(z.string(), z.unknown()),
    language: z
      .string()
      .regex(/^[a-zA-Z]{2,3}(-[a-zA-Z]{2,4})?$/, 'expected BCP-47 tag')
      .optional(),
  })
  .strict();

export type ExplainInput = z.infer<typeof explainInputSchema>;

export const askDocumentSchema = z
  .object({
    question: z.string().min(1).max(2000),
    topK: z.coerce.number().int().min(1).max(10).default(5),
    officeId: z.string().max(50).optional(),
  })
  .strict();

export type AskDocumentInput = z.infer<typeof askDocumentSchema>;

export const contextualHelpInputSchema = z
  .object({
    module: z.string().min(1).max(80),
    question: z.string().min(1).max(1000),
    language: z
      .string()
      .regex(/^[a-zA-Z]{2,3}(-[a-zA-Z]{2,4})?$/, 'expected BCP-47 tag')
      .optional(),
  })
  .strict();

export type ContextualHelpInput = z.infer<typeof contextualHelpInputSchema>;

export const anomalyDetectInputSchema = z
  .object({
    entityType: z.string().min(1).max(50),
    fields: z.record(z.string(), z.unknown()),
    language: z
      .string()
      .regex(/^[a-zA-Z]{2,3}(-[a-zA-Z]{2,4})?$/, 'expected BCP-47 tag')
      .optional(),
  })
  .strict();

export type AnomalyDetectInput = z.infer<typeof anomalyDetectInputSchema>;

export const voiceFillExtractInputSchema = z
  .object({
    transcript: z.string().min(1).max(4000),
    fields: z
      .array(
        z.object({
          key: z.string().min(1).max(100),
          label: z.string().min(1).max(150),
          type: z.string().min(1).max(50),
        }),
      )
      .min(1)
      .max(50),
    language: z
      .string()
      .regex(/^[a-zA-Z]{2,3}(-[a-zA-Z]{2,4})?$/, 'expected BCP-47 tag')
      .optional(),
  })
  .strict();

export type VoiceFillExtractInput = z.infer<typeof voiceFillExtractInputSchema>;

// ─── Office AI (Fill GPS + Standardize Address) ───────────────────────────────

export const officeGpsInputSchema = z
  .object({
    address: z.string().max(2000).optional(),
    cityCt: z.string().max(100).optional(),
    countryCt: z.string().max(100).optional(),
    regionCt: z.string().max(100).optional(),
  })
  .strict();

export type OfficeGpsInput = z.infer<typeof officeGpsInputSchema>;

export const officeStandardizeInputSchema = z
  .object({ address: z.string().min(1).max(2000) })
  .strict();

export type OfficeStandardizeInput = z.infer<typeof officeStandardizeInputSchema>;
