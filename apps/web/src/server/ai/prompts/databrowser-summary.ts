// Post-filter contextual summary. The DataBrowser sends the count + a few
// aggregate stats over the currently-filtered set (NOT raw rows — see the
// Cmd-K data-leak rule) and gets back a one-paragraph narration.
import { z } from 'zod';

export const systemPrompt = `
You write a one-paragraph narration of an applied data filter result, ≤3 sentences.

Output JSON only: {"summary": "<plain text>"}

Rules:
- You receive only aggregates (count, distinct-value breakdowns), never raw rows.
- Mention the count and at most 2 most-significant breakdowns.
- Do not speculate beyond the numbers provided.
- Reply in the user's language.
`.trim();

export interface FilterBreakdown {
  field: string;
  topValues: Array<{ value: string; count: number }>;
}

export interface SummaryInput {
  intent: string;
  totalCount: number;
  breakdowns: FilterBreakdown[];
  language?: string;
}

export function userPrompt(input: SummaryInput): string {
  const lines = [
    `User intent: ${input.intent}`,
    `Filtered total: ${input.totalCount}`,
    'Breakdowns:',
  ];
  for (const b of input.breakdowns) {
    const values = b.topValues.map((v) => `${v.value || '(empty)'}=${v.count}`).join(', ');
    lines.push(`- ${b.field}: ${values}`);
  }
  lines.push('', `Language: ${input.language ?? 'en'}`, 'Return JSON only.');
  return lines.join('\n');
}

export const outputSchema = z.object({
  summary: z.string().min(1).max(800),
});
export type SummaryOutput = z.infer<typeof outputSchema>;

export const meta = {
  surface: 'databrowser-summary',
  model: 'claude-sonnet-4-6',
  maxInputTokens: 1500,
  maxOutputTokens: 250,
} as const;
