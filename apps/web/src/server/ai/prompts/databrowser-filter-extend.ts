import { z } from 'zod';
import { filterGroupSchema } from './databrowser-filter-suggestions';

export const outputSchema = z.object({
  filterGroups: z.array(filterGroupSchema).max(3),
  reason: z.string().max(200).optional(),
});

export interface FilterExtendInput {
  language?: string;
  allowedFields: Array<{ name: string; type: 'text' | 'number' | 'date' | 'enum'; hint?: string; enumValues?: string[] }>;
  currentGroups: z.infer<typeof filterGroupSchema>[];
}

export const systemPrompt = `
You extend an existing DataBrowser filter with complementary conditions.
Return JSON only: {"filterGroups":[...],"reason":"short optional reason"}.
Use only allowed fields. Do not repeat equivalent existing conditions.
`.trim();

export function userPrompt(input: FilterExtendInput): string {
  const fields = input.allowedFields.map((field) => {
    const enums = field.enumValues ? ` enum: [${field.enumValues.join(', ')}]` : '';
    const hint = field.hint ? ` — ${field.hint}` : '';
    return `- ${field.name} (${field.type})${hint}${enums}`;
  }).join('\n');
  return `
Language: ${input.language ?? 'en'}
Allowed fields:
${fields}

Current groups:
${JSON.stringify(input.currentGroups)}
`.trim();
}

export type FilterExtendOutput = z.infer<typeof outputSchema>;
