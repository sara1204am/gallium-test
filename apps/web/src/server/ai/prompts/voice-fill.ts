// Voice Fill extraction prompt (P8, Tier 3).
// Given a Whisper transcript and a list of target form fields, extracts
// structured field values. Caller must present a confirm modal before applying.
import { z } from 'zod';

export const systemPrompt = `
You are a form-fill assistant. You receive a voice transcript and a list of form fields.
Extract ONLY the values that are clearly mentioned in the transcript.
Return JSON only — no prose, no preamble.
Do not infer values not mentioned. Leave unconfident fields out.
`.trim();

export interface VoiceFillInput {
  transcript: string;
  fields: Array<{ key: string; label: string; type: string }>;
  language?: string;
}

export function userPrompt(input: VoiceFillInput): string {
  const fieldList = input.fields
    .map((f) => `- ${f.key} (label: "${f.label}", type: ${f.type})`)
    .join('\n');
  return `
Transcript: "${input.transcript}"

Target fields:
${fieldList}

Return JSON: { "extracted": [ { "key": string, "value": string, "confidence": number } ] }
confidence is 0..1. Include only fields you are ≥0.6 confident about.
Language hint: ${input.language ?? 'en'}
`.trim();
}

export const outputSchema = z.object({
  extracted: z
    .array(
      z.object({
        key: z.string().max(100),
        value: z.string().max(4000),
        confidence: z.number().min(0).max(1),
      }),
    )
    .max(30),
});
export type VoiceFillOutput = z.infer<typeof outputSchema>;

export const meta = {
  surface: 'voice-fill',
  model: 'claude-sonnet-4-6',
  maxInputTokens: 3000,
  maxOutputTokens: 600,
} as const;
