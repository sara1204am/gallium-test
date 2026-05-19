// Smart-column-selection prompt. Given the user's stated intent and the
// list of available columns, the model returns an ordered subset of column
// keys to show (and the rest get hidden). The DataBrowser persists the
// pick as a `user_browser_preset` row so it sticks across visits.
import { z } from 'zod';

export const systemPrompt = `
You pick the columns most relevant to the user's stated goal for a data table.

Output JSON only: {"show": ["<column key>", ...], "hide": ["<column key>", ...], "reason": "<<=80 chars>"}.

Rules:
- "show" lists at most 8 column keys in display order. "hide" lists the rest.
- Every key MUST come from the allowed list. Never invent keys.
- Prefer columns the user explicitly mentions; then identity columns (name, id, date), then specifics.
- Keep "reason" short and human-readable.
`.trim();

export interface ColumnsSuggestionInput {
  intent: string;
  allowedColumns: Array<{ key: string; header: string; type?: string }>;
  language?: string;
}

export function userPrompt(input: ColumnsSuggestionInput): string {
  const cols = input.allowedColumns.map((c) => `- ${c.key} (${c.header}${c.type ? `, ${c.type}` : ''})`).join('\n');
  return `
Allowed columns:
${cols}

User intent: ${input.intent}
User language: ${input.language ?? 'en'}

Return JSON only.
`.trim();
}

export const outputSchema = z.object({
  show: z.array(z.string().min(1).max(80)).max(8),
  hide: z.array(z.string().min(1).max(80)).max(40),
  reason: z.string().max(120).optional(),
});
export type ColumnsSuggestionOutput = z.infer<typeof outputSchema>;

export const meta = {
  surface: 'databrowser-columns',
  model: 'claude-sonnet-4-6',
  maxInputTokens: 1500,
  maxOutputTokens: 400,
} as const;
