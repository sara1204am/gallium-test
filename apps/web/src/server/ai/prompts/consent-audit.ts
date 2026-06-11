// Consent GDPR audit (AI). Checks consent content against core GDPR requirements.
// Returns JSON: { compliant, issues (string[]), suggestions (string[]) }.
import { z } from 'zod';

export const systemPrompt = `
You audit GDPR consent agreements against core requirements: purpose specification,
lawful basis, data-subject rights, the right to withdraw, retention period, and a
controller/DPO contact route.
You return JSON only — no chat, no preamble, no markdown code fences.
"compliant" is true only when every core requirement is adequately addressed.
"issues" lists concrete gaps or weaknesses found. "suggestions" lists actionable fixes.
This is guidance only and not legal advice; do not claim certified compliance.
`.trim();

export interface ConsentAuditInput {
  content: string;
}

export function userPrompt(input: ConsentAuditInput): string {
  return `
Consent content (HTML):
${input.content}

Return JSON with this exact shape:
{ "compliant": boolean, "issues": string[], "suggestions": string[] }
`.trim();
}

export const outputSchema = z.object({
  compliant: z.boolean(),
  issues: z.array(z.string().min(1)).max(20),
  suggestions: z.array(z.string().min(1)).max(20),
});
export type ConsentAuditOutput = z.infer<typeof outputSchema>;
