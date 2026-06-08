import { z } from 'zod';

const SUPPORTED_OPS = ['eq', 'neq', 'contains', 'not_contains', 'gt', 'lt', 'gte', 'lte'] as const;

export const filterGroupSchema = z.object({
  operator: z.enum(['AND', 'OR']).default('AND'),
  conditions: z.array(z.object({
    field: z.string().min(1).max(80),
    op: z.enum(SUPPORTED_OPS),
    value: z.string().max(200),
  })).min(1).max(6),
});

export const outputSchema = z.object({
  suggestions: z.array(z.object({
    label: z.string().min(1).max(80),
    confidence: z.number().min(0).max(1),
    filterGroups: z.array(filterGroupSchema).min(1).max(3),
  })).max(4),
});

export interface FilterSuggestionsInput {
  query: string;
  language?: string;
  allowedFields: Array<{ name: string; type: 'text' | 'number' | 'date' | 'enum'; hint?: string; enumValues?: string[] }>;
}

export const systemPrompt = `
You suggest concise filter chips for a DataBrowser.
Return JSON only: {"suggestions":[{"label":"short label","confidence":0.0-1.0,"filterGroups":[...]}]}.
Use only allowed fields and supported operators. Do not invent fields. Prefer one or two high-confidence suggestions.
`.trim();

export function userPrompt(input: FilterSuggestionsInput): string {
  const fields = input.allowedFields.map((field) => {
    const enums = field.enumValues ? ` enum: [${field.enumValues.join(', ')}]` : '';
    const hint = field.hint ? ` — ${field.hint}` : '';
    return `- ${field.name} (${field.type})${hint}${enums}`;
  }).join('\n');
  return `
Language: ${input.language ?? 'en'}
Current search/query: ${input.query}

Allowed fields:
${fields}
`.trim();
}

export type FilterSuggestionsOutput = z.infer<typeof outputSchema>;
