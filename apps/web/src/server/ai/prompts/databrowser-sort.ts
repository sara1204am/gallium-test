// "Sort by relevance" suggestion. Given the user's intent and the available
// sortable columns, the model picks ONE sort (field + direction).
import { z } from 'zod';

export const systemPrompt = `
You suggest the single most useful sort for a data table.

Output JSON only: {"field": "<column key>", "dir": "asc" | "desc", "reason": "<<=80 chars>"}

Rules:
- "field" MUST come from the allowed sortable list. If none fits, return {"field": null, "dir": null, "reason": "no fit"}.
- Prefer "desc" for dates and counts unless the user implies "oldest" / "lowest".
`.trim();

export interface SortSuggestionInput {
  intent: string;
  sortableColumns: Array<{ key: string; header: string; type?: string }>;
}

export function userPrompt(input: SortSuggestionInput): string {
  const cols = input.sortableColumns.map((c) => `- ${c.key} (${c.header}${c.type ? `, ${c.type}` : ''})`).join('\n');
  return `
Sortable columns:
${cols}

User intent: ${input.intent}

Return JSON only.
`.trim();
}

export const outputSchema = z.object({
  field: z.string().min(1).max(80).nullable(),
  dir: z.enum(['asc', 'desc']).nullable(),
  reason: z.string().max(120).optional(),
});
export type SortSuggestionOutput = z.infer<typeof outputSchema>;

export const meta = {
  surface: 'databrowser-sort',
  model: 'claude-sonnet-4-6',
  maxInputTokens: 1000,
  maxOutputTokens: 200,
} as const;
