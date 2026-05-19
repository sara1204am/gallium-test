// Natural-language → BrowserFilter[] parser. Used by DataBrowser AI when
// the user types something like "active beneficiaries in Madrid created this
// week" into the Cmd-K bar. The model returns a JSON array of structured
// filters that the existing FilterBuilder evaluator runs client-side.
//
// Field whitelist is passed in per request — only those fields the caller's
// `_browser-schema.tsx` exposes can be referenced. The LLM is instructed to
// drop anything it can't map; we additionally validate at parse time and
// throw on out-of-whitelist references (defence in depth).
import { z } from 'zod';

const SUPPORTED_OPS = ['eq', 'neq', 'contains', 'not_contains', 'gt', 'lt'] as const;

export const systemPrompt = `
You translate a natural-language data filter into a strict JSON array of conditions.

The output MUST be a JSON object: {"groups": [{"operator": "AND" | "OR", "conditions": [{ "field": "<one of the allowed fields>", "op": "<one of: eq, neq, contains, not_contains, gt, lt>", "value": "<string>" }]}]}.

Rules:
- Use only the fields explicitly listed in "Allowed fields" — drop anything you cannot map.
- Prefer "contains" over "eq" for free-text columns; use "eq" for enums/IDs.
- Dates: convert relative phrases ("this week", "last 30 days") to ISO strings.
- Numbers: keep as numeric strings, use gt/lt for ranges.
- If the prompt cannot be confidently mapped, return {"groups": []}.
- Never invent operators or fields. Never include explanations — JSON only.
`.trim();

export interface NlFilterInput {
  question: string;
  language?: string;
  /** Field-name → human-readable hint pairs the LLM may reference. */
  allowedFields: Array<{ name: string; type: 'text' | 'number' | 'date' | 'enum'; hint?: string; enumValues?: string[] }>;
}

export function userPrompt(input: NlFilterInput): string {
  const lang = input.language ?? 'en';
  const fields = input.allowedFields
    .map((f) => {
      const enums = f.enumValues ? ` enum: [${f.enumValues.join(', ')}]` : '';
      const hint = f.hint ? ` — ${f.hint}` : '';
      return `- ${f.name} (${f.type})${hint}${enums}`;
    })
    .join('\n');
  return `
Allowed fields:
${fields}

User language: ${lang}
User question: ${input.question}

Return JSON only.
`.trim();
}

export const outputSchema = z.object({
  groups: z
    .array(
      z.object({
        operator: z.enum(['AND', 'OR']).default('AND'),
        conditions: z
          .array(
            z.object({
              field: z.string().min(1).max(80),
              op: z.enum(SUPPORTED_OPS),
              value: z.string().max(200),
            }),
          )
          .max(8),
      }),
    )
    .max(4),
});
export type NlFilterOutput = z.infer<typeof outputSchema>;

export const meta = {
  surface: 'databrowser-nl-filter',
  model: 'claude-sonnet-4-6',
  maxInputTokens: 2000,
  maxOutputTokens: 600,
} as const;
