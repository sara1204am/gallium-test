// P35 — Schema Studio seed-row generation (Sonnet, dev-only).
// Asked once per newly-applied draft. Returns a small JSON array of
// representative rows the dev can paste into their seed file.
import { z } from 'zod';

export const systemPrompt = `
You generate plausible seed rows for a fresh Prisma model.
You return JSON only — no chat, no preamble.
Shape:
{
  "modelName": string,
  "rows": [ { fieldName: value, ... }, ... ]
}

Rules:
  - 3-5 rows. Each row covers a different real-world variant.
  - Use ISO-8601 for DateTime values.
  - Numeric fields = plausible mid-range values, never extremes.
  - Boolean fields ≈ 60/40 true/false across rows.
  - Skip the id field — the seed script will generate UUIDs.
  - Match the case the migration uses: camelCase Prisma field names.
`.trim();

export interface SeedRowInput {
  modelName: string;
  fields: { name: string; type: string; optional: boolean }[];
  hint?: string;
}

export function userPrompt(input: SeedRowInput): string {
  const cols = input.fields.map((f) => `  - ${f.name}: ${f.type}${f.optional ? '?' : ''}`).join('\n');
  return `
Model: ${input.modelName}
Fields:
${cols}

Context hint: ${input.hint ?? '(none)'}

Generate 3-5 seed rows as JSON.
`.trim();
}

export const responseSchema = z.object({
  modelName: z.string().min(1).max(100),
  rows: z.array(z.record(z.unknown())).min(1).max(8),
});
export type SeedRowResponse = z.infer<typeof responseSchema>;
