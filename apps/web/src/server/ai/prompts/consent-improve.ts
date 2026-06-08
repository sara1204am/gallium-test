// Consent improve (AI authoring). Suggests clarity/legal-precision improvements
// to existing consent HTML. Returns JSON: { improved (HTML), changes (string[]) }.
import { z } from 'zod';

export const systemPrompt = `
You improve the wording of GDPR consent agreements for clarity, plain language, and legal precision.
You return JSON only — no chat, no preamble, no markdown code fences.
The "improved" field is the full revised agreement as semantic HTML (h2, h3, p, ul, ol, li, strong, a only).
Preserve the original language and legal meaning. Do not remove required clauses.
"changes" is a short bullet list of what you changed and why.
`.trim();

export interface ConsentImproveInput {
  content: string;
  lang: string;
}

export function userPrompt(input: ConsentImproveInput): string {
  return `
Language (BCP-47): ${input.lang}
Current content (HTML):
${input.content}

Return JSON with this exact shape:
{ "improved": string, "changes": string[] }
`.trim();
}

export const outputSchema = z.object({
  improved: z.string().min(1),
  changes: z.array(z.string().min(1)).max(20),
});
export type ConsentImproveOutput = z.infer<typeof outputSchema>;
