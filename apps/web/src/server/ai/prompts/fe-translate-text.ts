// P-FE-3 — Form Engine Single-String Translate.
//
// Light AI surface — Route Handler (no worker job).
// Translates a single UI string into one or more target languages.
// Used from the service/catalog/form-name quick-translate buttons in the editor.
//
// Model: Haiku-class (low cost; single string, fast response expected).
import { z } from 'zod';

export const systemPrompt = `
You translate a single text string for a humanitarian aid form management system.

Output JSON only — no prose, no markdown fences.
Shape: { "<lang>": "<translated string>", ... }
`.trim();

export interface TranslateTextInput {
  text: string;
  sourceLanguage: string;
  targetLanguages: string[];
  /** Optional context: "service name", "form title", "catalog option", etc. */
  context?: string;
}

export function userPrompt(input: TranslateTextInput): string {
  const contextLine = input.context ? `\nContext: ${input.context}` : '';
  return `
Source language: ${input.sourceLanguage}${contextLine}
Target languages: ${input.targetLanguages.join(', ')}
Text to translate: ${JSON.stringify(input.text)}

Return JSON: { "<lang>": "<translated string>", ... }
`.trim();
}

export const outputSchema = z.record(
  z.string().min(2).max(10),
  z.string().min(0).max(2000),
);
export type TranslateTextOutput = z.infer<typeof outputSchema>;

export const meta = {
  surface: 'form-engine-translate-text',
  promptId: 'P-FE-3',
  model: 'claude-haiku-4-5',
  maxInputTokens: 1_000,
  maxOutputTokens: 500,
} as const;
