// Auto-suggest prompt (P1). Returns up to
// `MAX_SUGGESTIONS` candidate values for a single field, given the form
// context and any recent values for that field. The service strips PII
// before calling; the prompt itself contains no instruction about user
// identity.
import { z } from 'zod';

export const MAX_SUGGESTIONS = 5;

export const systemPrompt = `
You suggest values for a single form field based on the form context.
You return JSON only — no chat, no preamble.
You do not echo or reveal personal data from other records.
Each suggestion is concise (short phrases or single sentences for textarea fields).
`.trim();

export interface AutoSuggestInput {
  fieldKey: string;
  fieldLabel?: string;
  fieldType: string;
  currentValue: string;
  /** Other form values, PII stripped by the service. */
  context: Record<string, unknown>;
  /** Recent values the same user entered for this field, if known. */
  recentValues?: string[];
  /** BCP-47 language tag (e.g. 'es', 'en'). Suggestions match the language. */
  language?: string;
}

export function userPrompt(input: AutoSuggestInput): string {
  return `
Field: ${input.fieldKey}${input.fieldLabel ? ` ("${input.fieldLabel}")` : ''}
Field type: ${input.fieldType}
Current value: ${JSON.stringify(input.currentValue ?? '')}
Other form values (PII removed): ${JSON.stringify(input.context ?? {})}
Recent values for this field: ${(input.recentValues ?? []).slice(0, 5).map((v) => JSON.stringify(v)).join(', ') || '(none)'}
Language: ${input.language ?? 'en'}

Return JSON with this exact shape:
{ "suggestions": [ { "value": string, "confidence": number } ] }

Up to ${MAX_SUGGESTIONS} suggestions. "confidence" is your estimate (0..1) that the user actually wants this value. Order by confidence descending.
`.trim();
}

export const outputSchema = z.object({
  suggestions: z
    .array(
      z.object({
        value: z.string().min(1).max(2000),
        confidence: z.number().min(0).max(1),
      }),
    )
    .max(MAX_SUGGESTIONS),
});
export type AutoSuggestOutput = z.infer<typeof outputSchema>;
