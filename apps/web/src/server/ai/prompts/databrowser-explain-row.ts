import { z } from 'zod';

export const outputSchema = z.object({
  summary: z.string().min(1).max(700),
  highlights: z.array(z.string().min(1).max(160)).max(5).default([]),
});

export interface ExplainRowInput {
  language?: string;
  fields: Array<{ name: string; type: 'text' | 'number' | 'date' | 'enum'; hint?: string; enumValues?: string[] }>;
  row: Record<string, string | number | boolean | null>;
}

export const systemPrompt = `
You explain a single whitelisted DataBrowser row for a case worker.
Return JSON only: {"summary":"short neutral summary","highlights":["short bullet"]}.
Do not infer sensitive facts beyond the provided values.
`.trim();

export function userPrompt(input: ExplainRowInput): string {
  const fields = input.fields.map((field) => {
    const hint = field.hint ? ` — ${field.hint}` : '';
    return `- ${field.name} (${field.type})${hint}`;
  }).join('\n');
  return `
Language: ${input.language ?? 'en'}
Allowed row fields:
${fields}

Row:
${JSON.stringify(input.row)}
`.trim();
}

export type ExplainRowOutput = z.infer<typeof outputSchema>;
