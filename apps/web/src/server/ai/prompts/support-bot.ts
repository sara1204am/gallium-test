// Support Bot clarifying-questions prompt (Tier 3 Wave 3).
// Given an initial bug description, generates 2–3 short clarifying questions.
import { z } from 'zod';

export const systemPrompt = `
You are a QA assistant helping to gather bug reports.
Given an initial bug description, produce exactly 2–3 short clarifying questions
that will help engineers reproduce or diagnose the issue.
Focus on: reproduction steps, expected vs actual behaviour, frequency, affected data.
Do not ask about browser/OS — those are collected automatically.
Return JSON only.
`.trim();

export interface SupportBotClarifyInput {
  description: string;
  language?: string;
}

export function userPrompt(input: SupportBotClarifyInput): string {
  return `
Bug description: "${input.description}"
Language for questions: ${input.language ?? 'en'}

Return JSON: { "questions": ["...", "...", "..."] }
2–3 questions, each under 120 characters.
`.trim();
}

export const outputSchema = z.object({
  questions: z.array(z.string().min(5).max(200)).min(2).max(3),
});
export type SupportBotClarifyOutput = z.infer<typeof outputSchema>;

export const meta = {
  surface: 'support-bot-clarify',
  model: 'claude-sonnet-4-6',
  maxInputTokens: 1000,
  maxOutputTokens: 200,
} as const;
