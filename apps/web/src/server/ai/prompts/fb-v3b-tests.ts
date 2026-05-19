// Form Builder v3b — AI auto-test generation for per-field validation rules.
// Given a field's validation block, produce concrete test cases with expected pass/fail.
import { z } from 'zod';

export const systemPrompt = `You are a QA engineer specialising in form validation.
Given a form field and its validation rules (expressed as DSL conditions), produce
test cases that a developer can use to verify the rules work correctly.

Rules:
- Return ONLY valid JSON — no prose, no markdown fences.
- Produce 4–8 test cases: mix of passing and failing inputs.
- Each test case must include "input" (the raw value as a string), "expectedValid"
  (true = valid, false = invalid), and "reason" (one sentence explaining why).
- Cover edge cases: empty string, boundary values, special characters.
- Do NOT repeat the same input twice.`;

interface TestsInput {
  fieldName: string;
  fieldLabel?: string;
  fieldType: string;
  validationRules: Array<{ expr: string; message: string; severity: string }>;
  language?: string;
}

export function userPrompt(input: TestsInput): string {
  return `Field: "${input.fieldName}" (type: ${input.fieldType}${input.fieldLabel ? `, label: "${input.fieldLabel}"` : ''})

Validation rules:
${input.validationRules.map((r, i) => `${i + 1}. [${r.severity}] expr="${r.expr}" → "${r.message}"`).join('\n')}

Language for "reason" text: ${input.language ?? 'en'}

Return JSON:
{
  "tests": [
    { "input": "...", "expectedValid": true|false, "reason": "..." },
    ...
  ]
}`;
}

export const responseSchema = z.object({
  tests: z
    .array(
      z.object({
        input: z.string(),
        expectedValid: z.boolean(),
        reason: z.string().max(300),
      }),
    )
    .min(1)
    .max(12),
});

export type TestCase = z.infer<typeof responseSchema>['tests'][number];
