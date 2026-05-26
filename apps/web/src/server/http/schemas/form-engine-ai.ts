// Zod request schemas for the synchronous Form Engine AI routes (Phase 8a).
// All schemas are `.strict()` (reject unknown keys) per the security rules.

import { z } from 'zod';

const langArray = z.array(z.string().min(2).max(10)).min(1).max(20);

/** A field reference the editor passes so the AI has cross-field context. */
const fieldRef = z.object({
  key: z.string().min(1).max(100),
  label: z.string().min(1).max(500),
  type: z.string().min(1).max(50),
});

// ─── P-FE-8: generate schema from prompt ────────────────────────────────────────

export const aiGenerateSchemaBody = z
  .object({
    description: z.string().min(1).max(2000),
    languages: langArray.default(['en']),
  })
  .strict();
export type AiGenerateSchemaBody = z.infer<typeof aiGenerateSchemaBody>;

// ─── P-FE-4: suggest common fields ──────────────────────────────────────────────

export const aiSuggestFieldsBody = z
  .object({
    /** The form's current field list (key/label/type), for context. */
    formFields: z.array(fieldRef).max(200).default([]),
    /** Optional form title to anchor the suggestions. */
    title: z.string().max(300).optional(),
    languages: langArray.default(['en']),
  })
  .strict();
export type AiSuggestFieldsBody = z.infer<typeof aiSuggestFieldsBody>;

// ─── P-FE-7: improve field (single-turn conversation) ───────────────────────────

const conversationMessage = z.object({
  role: z.enum(['user', 'assistant']),
  content: z.string().min(1).max(4000),
});

export const aiImproveFieldBody = z
  .object({
    field: z.object({
      key: z.string().min(1).max(100),
      label: z.string().min(1).max(500),
      type: z.string().min(1).max(50),
      validators: z.record(z.unknown()).optional(),
      relevant: z.string().max(2000).optional(),
      constraint: z.string().max(2000).optional(),
      calculation: z.string().max(2000).optional(),
    }),
    formFields: z.array(fieldRef).max(200).default([]),
    messages: z.array(conversationMessage).min(1).max(20),
    languages: langArray.default(['en']),
  })
  .strict();
export type AiImproveFieldBody = z.infer<typeof aiImproveFieldBody>;

// ─── P-FE-5: generate expression ────────────────────────────────────────────────

export const aiGenerateExpressionBody = z
  .object({
    description: z.string().min(1).max(1000),
    expressionType: z.enum(['constraint', 'relevant', 'calculation']),
    targetField: fieldRef,
    otherFields: z.array(fieldRef).max(100).default([]),
  })
  .strict();
export type AiGenerateExpressionBody = z.infer<typeof aiGenerateExpressionBody>;

// ─── P-FE-6: generate constraint message ────────────────────────────────────────

export const aiConstraintMessageBody = z
  .object({
    constraint: z.string().min(1).max(2000),
    field: fieldRef,
    languages: langArray,
  })
  .strict();
export type AiConstraintMessageBody = z.infer<typeof aiConstraintMessageBody>;

// ─── P-FE-3: translate text ─────────────────────────────────────────────────────

export const aiTranslateTextBody = z
  .object({
    text: z.string().min(1).max(2000),
    sourceLanguage: z.string().min(2).max(10).default('en'),
    targetLanguages: langArray,
    context: z.string().max(200).optional(),
  })
  .strict();
export type AiTranslateTextBody = z.infer<typeof aiTranslateTextBody>;

// ─── P-FE-8 (sub-surface B): catalog review ─────────────────────────────────────

export const aiCatalogReviewBody = z
  .object({
    catalogId: z.string().min(1).max(100),
  })
  .strict();
export type AiCatalogReviewBody = z.infer<typeof aiCatalogReviewBody>;
