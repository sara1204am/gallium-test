// P-FE-6 — Form Engine Generate Constraint Message.
//
// Light AI surface — Route Handler.
// Given an XLSForm constraint expression and a target field, generates a
// user-friendly error message in one or more languages that explains WHY
// the constraint failed.
//
// Model: Sonnet-class.
import { z } from 'zod';

export const systemPrompt = `
You write user-friendly validation error messages for humanitarian aid forms.
Given an XLSForm XPath constraint expression and a field description,
you return a brief, helpful message in each requested language that explains
what the user should enter.

The message is shown to end-users when they enter an invalid value.
Keep it under 15 words. Be specific. Use polite, inclusive language.
Do NOT include technical XPath syntax in the message.

Output JSON only. No prose, no fences.
`.trim();

export interface GenerateConstraintMessageInput {
  /** The constraint expression that failed. */
  constraint: string;
  /** The field the constraint is on. */
  field: { key: string; label: string; type: string };
  /** Languages to generate messages for, e.g. ["en","fr","es","bg"]. */
  languages: string[];
}

export function userPrompt(input: GenerateConstraintMessageInput): string {
  return `
Field: "${input.field.label}" (${input.field.type})
Constraint expression: ${input.constraint}
Languages: ${input.languages.join(', ')}

Generate a short, user-friendly error message for each language.

Return JSON: { "<lang>": "<error message>", ... }
`.trim();
}

export const outputSchema = z.record(
  z.string().min(2).max(10),
  z.string().min(1).max(500),
);
export type GenerateConstraintMessageOutput = z.infer<typeof outputSchema>;

export const meta = {
  surface: 'form-engine-constraint-message',
  promptId: 'P-FE-6',
  model: 'claude-sonnet-4-6',
  maxInputTokens: 2_000,
  maxOutputTokens: 500,
} as const;
