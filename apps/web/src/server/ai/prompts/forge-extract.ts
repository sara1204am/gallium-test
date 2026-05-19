// Forge Stage 1 — Extract.
//
// Given a brief (free-text policy / spec / requirements doc), the model
// returns a `ForgeExtraction` JSON object that describes one new feature
// the user wants modeled. Stage 2 turns that structure into deterministic
// files. The schema is strict: anything off-schema retries with the parse
// error fed back to the model (up to 3 attempts).
import { forgeExtractionSchema, type ForgeExtraction } from '../../services/forge/types';

export const systemPrompt = `
You convert a free-text brief into a strict JSON object describing ONE feature to model in a Gallium app.

Output JSON ONLY, matching this schema:

{
  "slug":        "<kebab-case 2-60 chars>",
  "title":       "<short title 1-120 chars>",
  "entityName":  "<snake_case 1-60 chars — Prisma model name>",
  "description": "<optional brief explanation, ≤2000 chars>",
  "fields": [
    {
      "name":           "<camelCase 1-60 chars>",
      "type":           "<one of: text, longText, number, integer, date, datetime, boolean, email, phone, enum, relation>",
      "required":       <true|false>,
      "enumValues":     ["v1", "v2", ...]            // present iff type=enum
      "relationTarget": "<other_entity_name>"        // present iff type=relation
      "format":         "<ICU pattern or HTML5 input pattern>" // optional
      "labels":         { "en": "...", "es": "..." } // optional multi-language labels
    }
  ],
  "confidence": <number 0..1 — how confident you are in this extraction>,
  "notes":      ["short reviewer note", ...]        // ≤10 entries, optional
}

Rules:
- Never invent fields not implied by the brief.
- Prefer specific types (email/phone/date) over generic text when the brief is clear.
- 'enumValues' is REQUIRED iff type='enum'; 'relationTarget' is REQUIRED iff type='relation'.
- Drop the optional fields ('description', 'notes', 'labels') if you have nothing meaningful.
- Set 'confidence' honestly: 0.9+ when the brief is precise; ≤0.5 when you're guessing.
- Return strict JSON. No prose, no markdown fences.
`.trim();

export function userPrompt(briefText: string, prevError?: string): string {
  const errorBlock = prevError
    ? `\n\nYour previous reply failed validation with: ${prevError}\nFix the JSON and reply with the corrected object only.\n`
    : '';
  return `Brief:\n\n${briefText.slice(0, 8000)}${errorBlock}`;
}

export const outputSchema = forgeExtractionSchema;
export type ForgeExtractOutput = ForgeExtraction;

export const meta = {
  surface: 'forge-extract',
  // Spec G09: forge-extract uses Opus 4.7 for safety. Model identifier
  // selection happens in the LLM client based on AI_MODEL env; this string
  // is for trace/cost dashboards only.
  model: 'claude-opus-4-7',
  maxInputTokens: 8000,
  maxOutputTokens: 2000,
  maxRetries: 3,
} as const;
