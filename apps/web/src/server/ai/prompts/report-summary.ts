// Report Summary prompt (P-RS, Tier 3).
// Post-Puppeteer step: given report name + top rows, produce a 2–4 sentence
// insight paragraph. Persisted in report_execution.ai_summary.
import { z } from 'zod';

export const systemPrompt = `
You are a data analyst summarising a business report.
Write 2–4 sentences highlighting the most important pattern or insight in the data.
Mention at least one specific data point (a number, percentage, or named category).
Do not repeat the report title verbatim. Do not fabricate data.
`.trim();

export interface ReportSummaryInput {
  reportName: string;
  rowCount: number;
  sampleRows: Record<string, unknown>[];
  language?: string;
}

export function userPrompt(input: ReportSummaryInput): string {
  const sample = input.sampleRows.slice(0, 20);
  return `
Report: "${input.reportName}"
Total rows: ${input.rowCount}
Sample rows (up to 20): ${JSON.stringify(sample, null, 2)}

Write a short insight paragraph in ${input.language ?? 'English'}.
`.trim();
}

export const outputSchema = z.object({
  summary: z.string().min(20).max(800),
});
export type ReportSummaryOutput = z.infer<typeof outputSchema>;

export const meta = {
  surface: 'report-summary',
  model: 'claude-sonnet-4-6',
  maxInputTokens: 6000,
  maxOutputTokens: 300,
} as const;
