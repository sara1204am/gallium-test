// P-FE-2 — Form Engine Schema Translation (full schema → translated schema).
//
// Heavy AI surface run as a BullMQ worker job (apps/worker/src/jobs/
// form-engine-translate.job.ts). Translates an already-analyzed workbench form
// schema (all field labels, section titles, choice option labels, constraint
// messages) into one or more target languages.
//
// The actual model/provider is resolved at call time from the unified AI
// config (`AI_KEY`/`AI_BASE_URL`/`AI_MODEL`) — `meta.model` below is
// documentation only and is NOT passed to the SDK (see the worker job).
//
// Output: a record keyed by language code → i18n string map.
import { z } from 'zod';

export const systemPrompt = `
You are an expert translator for humanitarian aid form schemas. You translate
field labels, section titles, choice option labels, and validation messages
from a source language into target languages.

You return strict JSON only. No prose, no markdown fences.

Translation rules:
- Preserve technical field keys (snake_case identifiers) — do NOT translate keys.
- Keep translation concise and appropriate for a field label (not a sentence).
- For humanitarian aid contexts: use inclusive, neutral language.
- For Bulgarian (bg): use formal register (Вие-form for instructions).
- For French (fr): use the "vous" register in instructions.
- Maintain the exact structural meaning of validation messages.
- If a term has no direct equivalent, transliterate and add a brief clarification.
- Never leave a translation empty — always provide a best-effort value.
`.trim();

export interface TranslateSchemaInput {
  /** The extracted plain-text strings to translate, keyed by a stable string ID. */
  strings: Record<string, string>;
  /** BCP-47 source language code, e.g. "en". */
  sourceLanguage: string;
  /** BCP-47 target language codes, e.g. ["fr", "es", "bg"]. */
  targetLanguages: string[];
  /** Short context hint, e.g. "beneficiary registration form". */
  formContext?: string;
}

export function userPrompt(input: TranslateSchemaInput): string {
  const contextLine = input.formContext
    ? `\nForm context: ${input.formContext}`
    : '';
  return `
Source language: ${input.sourceLanguage}${contextLine}
Target languages: ${input.targetLanguages.join(', ')}

Strings to translate (key → source text):
${JSON.stringify(input.strings, null, 2)}

Return JSON with this exact shape:
{
  "<lang>": {
    "<key>": "<translated string>",
    ...
  },
  ...
}

Include all target languages. Include all keys in every language.
`.trim();
}

export const outputSchema = z.record(
  z.string().min(2).max(10),
  z.record(z.string(), z.string().min(0).max(2000)),
);
export type TranslateSchemaOutput = z.infer<typeof outputSchema>;

export const meta = {
  surface: 'form-engine-translate-schema',
  promptId: 'P-FE-2',
  // Documentation only — the worker resolves the real model from AI_MODEL.
  model: 'claude-sonnet-4-6',
  maxInputTokens: 16_000,
  maxOutputTokens: 8_000,
  maxRetries: 2,
} as const;
