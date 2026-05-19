// P-FE-8 — Form Engine Catalog Auto-Detect + AI Review.
//
// Light AI surface — two Route Handlers sharing this prompt module.
// Sub-surface A: Catalog auto-detect — scans a form schema to identify inline
//   choice lists that could be promoted to shared catalogs.
// Sub-surface B: Catalog AI-review — reviews a specific catalog and suggests
//   deduplication, label improvements, or editability flag.
//
// Model: Sonnet-class.
import { z } from 'zod';

// ─── Sub-surface A: Catalog auto-detect ──────────────────────────────────────

export const detectSystemPrompt = `
You are an expert in form data management. You analyse form choice-list data
to identify patterns that suggest a field's options should be promoted to a
shared, reusable catalog (e.g. country lists, ethnicity lists, cause-of-harm
categories, service type codes).

You return strict JSON. No prose, no markdown.
`.trim();

export interface AnalyzeCatalogsInput {
  /** All inline choice lists in the form, keyed by list name. */
  choiceLists: Record<string, Array<{ value: string; label: string }>>;
  /** Existing catalog names/codes in the project (to detect near-duplicates). */
  existingCatalogs: Array<{ code: string; name: string; optionCount: number }>;
  /** Project languages. */
  languages: string[];
}

export function analyzeCatalogsPrompt(input: AnalyzeCatalogsInput): string {
  return `
Analyse the inline choice lists below and identify which ones are strong
candidates for promotion to shared catalogs.

Existing project catalogs:
${input.existingCatalogs.map((c) => `  - ${c.code} ("${c.name}", ${c.optionCount} options)`).join('\n') || '  (none yet)'}

Inline choice lists in this form:
${Object.entries(input.choiceLists)
  .map(([name, opts]) => {
    const sample = opts.slice(0, 5).map((o) => `"${o.label}"`).join(', ');
    const more = opts.length > 5 ? ` … (${opts.length} total)` : '';
    return `  ${name}: [${sample}${more}]`;
  })
  .join('\n')}

Return JSON:
{
  "promotionCandidates": [
    {
      "listName"   : "<the inline list name>",
      "suggestedCode"  : "<snake_case catalog code>",
      "suggestedName"  : "<human-readable catalog name>",
      "reason"     : "<why it should be a shared catalog>",
      "nearDuplicate"  : "<code of existing catalog if near-duplicate, else null>",
      "confidence" : <number 0..1>
    },
    ...
  ]
}
`.trim();
}

const promotionCandidate = z.object({
  listName: z.string().min(1),
  suggestedCode: z.string().min(1).max(100),
  suggestedName: z.string().min(1).max(200),
  reason: z.string().min(1).max(500),
  nearDuplicate: z.string().max(100).nullable(),
  confidence: z.number().min(0).max(1),
});

export const analyzeCatalogsOutputSchema = z.object({
  promotionCandidates: z.array(promotionCandidate).max(100),
});
export type AnalyzeCatalogsOutput = z.infer<typeof analyzeCatalogsOutputSchema>;

// ─── Sub-surface B: Catalog AI-review (editable flag) ────────────────────────

export const reviewSystemPrompt = `
You are a data-quality specialist for humanitarian aid form systems. You review
a shared catalog (a list of choices/options) and provide:
  1. A recommendation on whether the catalog should be "editable" (i.e. allow
     form-fill-time additions by field workers) or locked.
  2. Suggestions for duplicate or near-duplicate option values.
  3. Suggestions for missing standard options (e.g. a "Gender" catalog missing
     "Prefer not to say").

Return strict JSON. No prose, no markdown.
`.trim();

export interface CatalogReviewInput {
  catalog: {
    code: string;
    name: string;
    editable: boolean;
    options: Array<{ value: string; label: string; uid: string }>;
  };
  languages: string[];
}

export function catalogReviewPrompt(input: CatalogReviewInput): string {
  const opts = input.catalog.options
    .slice(0, 100)
    .map((o) => `  - ${o.value}: "${o.label}"`)
    .join('\n');

  return `
Review this catalog:
  Code: ${input.catalog.code}
  Name: "${input.catalog.name}"
  Currently editable: ${input.catalog.editable}
  Options (${input.catalog.options.length} total):
${opts}

Return JSON:
{
  "editableRecommendation": <true|false>,
  "editableRationale"     : "<one sentence>",
  "duplicateSuggestions"  : [
    { "valueA": "...", "valueB": "...", "reason": "..." },
    ...
  ],
  "missingSuggestions"    : [
    { "value": "...", "label": "...", "reason": "..." },
    ...
  ]
}
`.trim();
}

const duplicateSuggestion = z.object({
  valueA: z.string(),
  valueB: z.string(),
  reason: z.string().max(300),
});
const missingSuggestion = z.object({
  value: z.string().min(1).max(200),
  label: z.string().min(1).max(500),
  reason: z.string().max(300),
});

export const catalogReviewOutputSchema = z.object({
  editableRecommendation: z.boolean(),
  editableRationale: z.string().min(1).max(500),
  duplicateSuggestions: z.array(duplicateSuggestion).max(50),
  missingSuggestions: z.array(missingSuggestion).max(20),
});
export type CatalogReviewOutput = z.infer<typeof catalogReviewOutputSchema>;

// ─── Shared meta ─────────────────────────────────────────────────────────────

export const meta = {
  surface: 'form-engine-catalogs',
  promptId: 'P-FE-8',
  model: 'claude-sonnet-4-6',
  maxInputTokens: 8_000,
  maxOutputTokens: 2_000,
} as const;
