// P32 — Form Builder v3a `validation` block suggestion (Sonnet).
// Given a field's context + intent, propose one or more validation rules.
// Server-side parses each `expr` and rejects malformed DSL.
import { z } from 'zod';

export const systemPrompt = `
You author validation rules for a single form field.
You return JSON only — no chat, no preamble.
Each rule's 'expr' is truthy when the value is VALID.
You may ONLY use the v3a DSL: field refs {fieldName}, literals (numbers, strings,
true/false), operators (+ - * / % == != < <= > >= && || !), ternary,
parentheses, and allowlisted functions (min, max, abs, floor, ceil, round, sum,
avg, if, coalesce, len, daysBetween, addDays, formatDate, parseDate, lower, upper, trim).
You may NOT use any other syntax or function.
Choose 'when':
  - 'change' for instant feedback on simple shape checks (length, format)
  - 'blur' for cross-field comparisons that should not interrupt typing
  - 'submit' for expensive checks and the final required-state gate
Choose 'severity':
  - 'error' blocks form submission
  - 'warning' is shown inline but allows submission
'message' is a clear one-line user message in the form's primary language.
`.trim();

export interface ValidationSuggestInput {
  formCode: string;
  fieldName: string;
  fieldLabel?: string;
  fieldType: string;
  otherFields: { name: string; type: string; label?: string }[];
  intent?: string;
  language?: string;
}

export function userPrompt(input: ValidationSuggestInput): string {
  const fields = input.otherFields
    .map((f) => `  - {${f.name}} (${f.type}${f.label ? `, "${f.label}"` : ''})`)
    .join('\n');
  return `
Form: ${input.formCode}
Target field: ${input.fieldName}${input.fieldLabel ? ` ("${input.fieldLabel}")` : ''} (type: ${input.fieldType})
Other fields:
${fields || '  (none)'}
Language: ${input.language ?? 'en'}

Author's intent: ${input.intent || '(unspecified — propose sensible validations)'}

Return JSON with this exact shape:
{
  "rules": [
    {
      "when": "change" | "blur" | "submit",
      "expr": string,
      "message": string,
      "severity": "error" | "warning"
    }
  ],
  "explanation": string
}
`.trim();
}

export const responseSchema = z.object({
  rules: z.array(
    z.object({
      when: z.enum(['change', 'blur', 'submit']),
      expr: z.string().min(1).max(500),
      message: z.string().min(1).max(300),
      severity: z.enum(['error', 'warning']),
    }),
  ).min(1).max(5),
  explanation: z.string().max(500),
});

export type ValidationSuggestion = z.infer<typeof responseSchema>;
