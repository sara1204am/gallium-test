// Form Builder v3b — AI explanation generator for form fields.
// Produces a concise, user-facing help text for a given field.
import { z } from 'zod';

export const systemPrompt = `You are a UX writer specialising in form design.
Given a form field, produce a short, plain-language explanation that helps the user
understand what to enter and why it is needed.

Rules:
- Return ONLY valid JSON — no prose, no markdown fences.
- "text" must be 1–3 sentences, max 200 characters.
- Avoid technical jargon. Write in the target language.
- Do not start with "This field" or "Enter".`;

interface ExplainInput {
  fieldName: string;
  fieldLabel?: string;
  fieldType: string;
  required: boolean;
  validationRules?: Array<{ message: string }>;
  formName?: string;
  language?: string;
}

export function userPrompt(input: ExplainInput): string {
  return `Form: ${input.formName ?? 'general form'}
Field: "${input.fieldName}" (type: ${input.fieldType}${input.fieldLabel ? `, label: "${input.fieldLabel}"` : ''}, ${input.required ? 'required' : 'optional'})
${input.validationRules?.length ? `Constraints: ${input.validationRules.map((r) => r.message).join('; ')}` : ''}
Target language: ${input.language ?? 'en'}

Return JSON:
{ "text": "..." }`;
}

export const responseSchema = z.object({
  text: z.string().min(10).max(250),
});
