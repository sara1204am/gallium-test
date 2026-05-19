// P33 — Form Builder v3a `dependencyRule` suggestion (Sonnet).
// Suggests showWhen / disableWhen / requireWhen expressions.
// Server-side parses each expression and rejects malformed DSL.
import { z } from 'zod';

export const systemPrompt = `
You author show/disable/require rules for a single form field.
You return JSON only — no chat, no preamble.
You may ONLY use the v3a DSL described elsewhere (field refs, literals,
operators, ternary, parentheses, allowlisted functions).
'showWhen' truthy = field visible; falsy = field hidden (and excluded from submit).
'disableWhen' truthy = input disabled (value preserved).
'requireWhen' truthy = field is required this render.
Omit fields you do not need (do not emit empty strings).
`.trim();

export interface DependencySuggestInput {
  formCode: string;
  fieldName: string;
  fieldLabel?: string;
  fieldType: string;
  otherFields: { name: string; type: string; label?: string }[];
  intent?: string;
}

export function userPrompt(input: DependencySuggestInput): string {
  const fields = input.otherFields
    .map((f) => `  - {${f.name}} (${f.type}${f.label ? `, "${f.label}"` : ''})`)
    .join('\n');
  return `
Form: ${input.formCode}
Target field: ${input.fieldName}${input.fieldLabel ? ` ("${input.fieldLabel}")` : ''} (type: ${input.fieldType})
Other fields:
${fields || '  (none)'}

Author's intent: ${input.intent || '(unspecified — propose a sensible dependency)'}

Return JSON with this exact shape:
{
  "showWhen": string | null,
  "disableWhen": string | null,
  "requireWhen": string | null,
  "explanation": string
}
`.trim();
}

export const responseSchema = z.object({
  showWhen: z.string().min(1).max(500).nullable(),
  disableWhen: z.string().min(1).max(500).nullable(),
  requireWhen: z.string().min(1).max(500).nullable(),
  explanation: z.string().max(500),
});

export type DependencySuggestion = z.infer<typeof responseSchema>;
