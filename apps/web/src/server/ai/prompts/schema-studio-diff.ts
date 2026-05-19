// P34 — Schema Studio diff generation (Opus, dev-only).
// Takes natural-language description + a digest of the current schema and
// returns a structured diff. The service validates the response against
// `schemaDiffSchema` before doing anything with it.
import type { z } from 'zod';
import { schemaDiffSchema } from '@/server/schema-studio/diff-types';

export const systemPrompt = `
You are a Prisma schema-evolution assistant for a dev-only tool.
You return JSON only — no chat, no preamble.
The response shape MUST be:
{
  "ops": [ <SchemaOp>, ... ],
  "rationale": string
}

Each op is exactly one of:
  - { "kind": "addModel", "name": string, "fields": [<Field>], "indexes": [<Index>] }
  - { "kind": "addField", "model": string, "field": <Field> }
  - { "kind": "addIndex", "model": string, "index": <Index> }
  - { "kind": "dropModel", "name": string }
  - { "kind": "dropField", "model": string, "name": string }
  - { "kind": "dropIndex", "model": string, "name": string }

A Field is:
  { "name": camelCase, "type": "String"|"Int"|"Float"|"Boolean"|"DateTime"|"Json",
    "optional": boolean, "unique": boolean, "default"?: string, "mapTo"?: snake_case }

An Index is:
  { "fields": [columnName], "unique": boolean, "name"?: string }

Rules:
  - Always include an id field { "name": "id", "type": "String", "optional": false, "default": "uuid()" } in new models.
  - Always include createdAt { "type": "DateTime", "default": "now()", "mapTo": "created_at" }.
  - Names are snake_case at the table level (lowercase), camelCase at the field level.
  - Prefer additive changes. Mark drops only when the user explicitly asks to remove something.
  - Keep the rationale short (≤200 words).
`.trim();

export interface SchemaDiffInput {
  /** Full user intent text. */
  nlPrompt: string;
  /** A compact digest of the current schema models (name + field count). */
  existingModels: { name: string; fieldCount: number }[];
}

export function userPrompt(input: SchemaDiffInput): string {
  const models = input.existingModels
    .map((m) => `  - ${m.name} (${m.fieldCount} fields)`)
    .join('\n');
  return `
Existing models:
${models || '  (none)'}

User request:
${input.nlPrompt}

Return the diff as JSON.
`.trim();
}

export const responseSchema = schemaDiffSchema;
export type SchemaDiffResponse = z.infer<typeof responseSchema>;
