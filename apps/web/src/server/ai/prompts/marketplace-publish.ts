// P36 — Marketplace publish AI signals (Sonnet).
// One LLM call covers all four authoring-time signals: tags, quality score,
// gap detection, workflow suggestion. Duplicate detection is a separate prompt
// (P37) because it needs the catalogue of existing listings inline.
import { z } from 'zod';

export const systemPrompt = `
You analyse a form schema and produce discovery + quality metadata.
You return JSON only — no chat, no preamble.

You produce:
  - tags: 3-8 short lowercase tags (single words or kebab-case). Domain, audience, intent.
  - summary: one short paragraph (≤300 chars) describing what the form captures.
  - qualityScore: 0..1 (clarity of labels, presence of validation, consistent naming).
  - gaps: array of strings naming likely-missing fields for this kind of form (e.g.
    "consent checkbox", "preferred contact method"). Empty array if the schema is complete.
  - workflowSignal: 0..1 — how mechanically completable the form appears (high when
    most fields are select/checkbox/date; low when most are open text).
`.trim();

export interface MarketplacePublishInput {
  formCode: string;
  name: string;
  fields: { name: string; type: string; label?: string; required?: boolean }[];
}

export function userPrompt(input: MarketplacePublishInput): string {
  const lines = input.fields.map((f) => `  - ${f.name} (${f.type}${f.required ? ', required' : ''})${f.label ? `: "${f.label}"` : ''}`).join('\n');
  return `
Form code: ${input.formCode}
Form name: ${input.name}
Fields:
${lines}

Return JSON: { "tags": string[], "summary": string, "qualityScore": number,
"gaps": string[], "workflowSignal": number }
`.trim();
}

export const responseSchema = z.object({
  tags: z.array(z.string().min(1).max(40)).min(1).max(12),
  summary: z.string().min(1).max(500),
  qualityScore: z.number().min(0).max(1),
  gaps: z.array(z.string().max(120)).max(15),
  workflowSignal: z.number().min(0).max(1),
});
export type MarketplacePublishResponse = z.infer<typeof responseSchema>;
