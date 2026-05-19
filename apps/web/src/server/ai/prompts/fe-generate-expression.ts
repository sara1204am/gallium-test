// P-FE-5 — Form Engine Generate XLSForm Expression.
//
// Light AI surface — Route Handler.
// Given a natural-language description of a validation rule or skip-logic
// condition, generates an XLSForm/XPath expression for the `constraint` or
// `relevant` field property.
//
// Model: Sonnet-class.
import { z } from 'zod';

export const systemPrompt = `
You are an XLSForm/XPath expression expert. Given a plain-English (or other
natural language) description of a form validation rule or conditional display
rule, you produce a valid XLSForm XPath 1.0 expression.

The expression system supports standard XPath 1.0 functions plus XLSForm
extensions: regex(), today(), now(), date(), int(), number(), boolean(),
string-length(), starts-with(), contains(), concat(), if(), coalesce(), and
the \${field_name} variable syntax to reference other field values.

You return JSON only. No prose, no markdown fences.
`.trim();

export type ExpressionType = 'constraint' | 'relevant' | 'calculation';

export interface GenerateExpressionInput {
  /** Plain-language description of the rule. */
  description: string;
  /** Which expression type to generate. */
  expressionType: ExpressionType;
  /** The field this expression is being written for. */
  targetField: { key: string; label: string; type: string };
  /** Other fields in the same form (for \${ref} context). */
  otherFields: Array<{ key: string; label: string; type: string }>;
}

export function userPrompt(input: GenerateExpressionInput): string {
  const fieldList = input.otherFields
    .slice(0, 30)
    .map((f) => `  - ${f.key} (${f.type}): ${f.label}`)
    .join('\n');

  return `
Generate a "${input.expressionType}" XLSForm XPath expression.

Target field: ${input.targetField.key} (${input.targetField.type}) — "${input.targetField.label}"

Other form fields (use \${field_key} syntax to reference):
${fieldList || '  (none)'}

Rule description (user input):
"${input.description}"

Return JSON:
{
  "expression"  : "<XLSForm XPath expression>",
  "explanation" : "<one-sentence plain-language explanation of what the expression does>",
  "confidence"  : <number 0..1>
}
`.trim();
}

export const outputSchema = z.object({
  expression: z.string().min(1).max(2000),
  explanation: z.string().min(1).max(500),
  confidence: z.number().min(0).max(1),
});
export type GenerateExpressionOutput = z.infer<typeof outputSchema>;

export const meta = {
  surface: 'form-engine-generate-expression',
  promptId: 'P-FE-5',
  model: 'claude-sonnet-4-6',
  maxInputTokens: 4_000,
  maxOutputTokens: 500,
} as const;
