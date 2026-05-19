// P31 — Form Builder v3a `calc` block suggestion (Sonnet).
// Given a form field's context, suggest a DSL `expr` + `watches[]` for a derived
// value. Output is parsed server-side; malformed DSL is rejected before reaching
// the editor.
import { z } from 'zod';

export const systemPrompt = `
You author a calc rule for a single form field.
You return JSON only — no chat, no preamble.
You may ONLY use these tokens in the expression:
  - field refs: {fieldName}
  - literals: numbers, single-quoted strings, true, false
  - operators: + - * / %  ==  !=  <  <=  >  >=  &&  ||  !
  - ternary: cond ? then : else
  - parentheses: ( )
  - functions (exact spelling): min, max, abs, floor, ceil, round, sum, avg,
    if, coalesce, len, daysBetween, addDays, formatDate, parseDate, lower, upper, trim
You may NOT use: =, ;, new, function definitions, property access (.), array indexing ([]),
  any function not on the list, any other operator.
You list every field referenced in 'watches'. Keep expressions short.
`.trim();

export interface CalcSuggestInput {
  formCode: string;
  fieldName: string;
  fieldLabel?: string;
  fieldType: string;
  otherFields: { name: string; type: string; label?: string }[];
  intent?: string;
}

export function userPrompt(input: CalcSuggestInput): string {
  const fields = input.otherFields
    .map((f) => `  - {${f.name}} (${f.type}${f.label ? `, "${f.label}"` : ''})`)
    .join('\n');
  return `
Form: ${input.formCode}
Target field: ${input.fieldName}${input.fieldLabel ? ` ("${input.fieldLabel}")` : ''} (type: ${input.fieldType})
Other fields available:
${fields || '  (none)'}

Author's intent: ${input.intent || '(unspecified — propose a sensible calc)'}

Return JSON with this exact shape:
{ "expr": string, "watches": string[], "readOnly": boolean, "explanation": string }
`.trim();
}

export const responseSchema = z.object({
  expr: z.string().min(1).max(500),
  watches: z.array(z.string().min(1).max(100)).max(20),
  readOnly: z.boolean(),
  explanation: z.string().max(500),
});

export type CalcSuggestion = z.infer<typeof responseSchema>;
