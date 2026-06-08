import { z } from 'zod';
import { filterGroupSchema } from './databrowser-filter-suggestions';

export const outputSchema = z.object({
  presets: z.array(z.object({
    id: z.string().min(1).max(60),
    label: z.string().min(1).max(80),
    description: z.string().max(160).optional(),
    filterGroups: z.array(filterGroupSchema).min(1).max(3),
    sort: z.object({
      field: z.string().min(1).max(80),
      dir: z.enum(['asc', 'desc']),
    }).optional(),
  })).max(6),
});

export interface PresetsInput {
  language?: string;
  allowedFields: Array<{ name: string; type: 'text' | 'number' | 'date' | 'enum'; hint?: string; enumValues?: string[] }>;
}

export const systemPrompt = `
You create useful saved-view presets for a beneficiary DataBrowser.
Return JSON only. Use only allowed fields. Presets must be practical, short, and safe.
`.trim();

export function userPrompt(input: PresetsInput): string {
  const fields = input.allowedFields.map((field) => {
    const enums = field.enumValues ? ` enum: [${field.enumValues.join(', ')}]` : '';
    const hint = field.hint ? ` — ${field.hint}` : '';
    return `- ${field.name} (${field.type})${hint}${enums}`;
  }).join('\n');
  return `
Language: ${input.language ?? 'en'}
Allowed fields:
${fields}
`.trim();
}

export type PresetsOutput = z.infer<typeof outputSchema>;
