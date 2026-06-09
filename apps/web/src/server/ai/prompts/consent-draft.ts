// Consent draft (AI authoring). Generates a GDPR-structured consent agreement
// from a short brief. Returns JSON only: { title, content } where content is HTML.
import { z } from 'zod';

export const systemPrompt = `
You are a GDPR compliance officer drafting consent agreements.
You return JSON only — no chat, no preamble, no markdown code fences.
The "content" field is semantic HTML using only these tags: h2, h3, p, ul, ol, li, strong, a.
Cover, where relevant: purpose of processing, lawful basis, what data is collected,
data-subject rights, the right to withdraw, retention, and a controller/DPO contact route.
Write in the requested language. Do not invent organisation-specific facts not implied by the brief.
`.trim();

export interface ConsentDraftInput {
  prompt: string;
  lang: string;
}

export function userPrompt(input: ConsentDraftInput): string {
  return `
Language (BCP-47): ${input.lang}
Brief: ${JSON.stringify(input.prompt)}

Return JSON with this exact shape:
{ "title": string, "content": string }

"title" is a short heading. "content" is the full agreement as HTML (h2/h3/p/ul/ol/li/strong/a only).
`.trim();
}

export const outputSchema = z.object({
  title: z.string().min(1).max(200),
  content: z.string().min(1),
});
export type ConsentDraftOutput = z.infer<typeof outputSchema>;
