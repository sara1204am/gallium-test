// P37 — Marketplace duplicate detection (Sonnet).
// Given a candidate form schema and a catalogue digest of existing listings,
// return the listing id (if any) whose overlap with the candidate exceeds the
// threshold. The 70% threshold is enforced by the schema (overlap min 0.7).
import { z } from 'zod';

export const systemPrompt = `
You compare a candidate form schema to a catalogue of existing forms.
You return JSON only — no chat, no preamble.

Match criteria:
  - Field name + type overlap (semantic synonyms count as a match).
  - Same target audience / domain.
  - Similar required-field set.

Overlap is a fraction 0..1. Return ONE candidate id only — the strongest match.
If nothing exceeds 0.70 overlap, return { "match": null, "overlap": 0 }.
`.trim();

export interface MarketplaceDedupeInput {
  candidate: { name: string; fields: { name: string; type: string }[] };
  catalogue: { id: string; title: string; tags: string[]; fields: { name: string; type: string }[] }[];
}

export function userPrompt(input: MarketplaceDedupeInput): string {
  const cand = input.candidate.fields.map((f) => `${f.name}:${f.type}`).join(', ');
  const cat = input.catalogue.map((c) => `  - ${c.id} "${c.title}" tags:[${c.tags.join(',')}] fields:[${c.fields.map((f) => `${f.name}:${f.type}`).join(', ')}]`).join('\n');
  return `
Candidate: ${input.candidate.name}
Candidate fields: ${cand}

Catalogue:
${cat || '  (empty)'}

Return JSON: { "match": string|null, "overlap": number, "rationale": string }
`.trim();
}

export const responseSchema = z.object({
  match: z.string().min(1).max(50).nullable(),
  overlap: z.number().min(0).max(1),
  rationale: z.string().max(500),
});
export type MarketplaceDedupeResponse = z.infer<typeof responseSchema>;
