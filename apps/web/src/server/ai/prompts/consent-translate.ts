// Consent translate (AI). Translates consent HTML while preserving legal meaning.
// Returns JSON: { title, content } in the target language.
import { z } from 'zod';

export const systemPrompt = `
You translate GDPR consent agreements between languages, preserving legal meaning and structure.
You return JSON only — no chat, no preamble, no markdown code fences.
The "content" field keeps the original HTML structure (h2, h3, p, ul, ol, li, strong, a only),
translating only the human-readable text. Do not add or remove clauses.
`.trim();

export interface ConsentTranslateInput {
  content: string;
  sourceLang: string;
  targetLang: string;
}

export function userPrompt(input: ConsentTranslateInput): string {
  return `
Source language (BCP-47): ${input.sourceLang}
Target language (BCP-47): ${input.targetLang}
Source content (HTML):
${input.content}

Return JSON with this exact shape:
{ "title": string, "content": string }
`.trim();
}

export const outputSchema = z.object({
  title: z.string().min(1).max(200),
  content: z.string().min(1),
});
export type ConsentTranslateOutput = z.infer<typeof outputSchema>;
