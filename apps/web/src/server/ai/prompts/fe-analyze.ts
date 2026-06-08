// P-FE-1 — Form Engine Document → Schema (Analyze).
//
// Heavy AI surface run as a BullMQ worker job (apps/worker/src/jobs/
// form-engine-analyze.job.ts). Document text is extracted by mammoth (DOCX),
// pdf-parse (PDF), or sharp (images, sent as a vision data-URL) BEFORE this
// prompt is called; `documentText` holds the extracted plain text (image
// documents send an empty `documentText` plus the base64 image content).
//
// The actual model/provider is resolved at call time from the unified AI
// config (`AI_KEY`/`AI_BASE_URL`/`AI_MODEL`) — `meta.model` below is
// documentation only and is NOT passed to the SDK (see the worker job).
//
// Output: validated against `outputSchema` (re-exported to the worker), then
// `normalizeFieldElements` coerces top-level validation flags to the canonical
// `validators`-nested LeafField shape before persisting.
import { z } from 'zod';

export const systemPrompt = `
You are an AI assistant that converts source form documents (PDFs, Word files,
or images of paper forms) into a structured JSON schema for a digital form system.

Your output is a strict JSON object. No prose, no markdown fences, no extra keys.

The schema you produce will be used directly by a form-rendering engine. Every
field must have:
  - "key"   : a concise snake_case identifier (no spaces, no special chars)
  - "type"  : one of text | textarea | number | select | multiselect | radio |
               checkbox | datetime | message | upload | rating | calculate | hidden
  - "label" : the field label as it appears in the source document (the default
               language text — may be Bulgarian, French, English, or Spanish)

Optional per-field properties when evident from the source:
  - "required"    : true / false
  - "options"     : [{"value":"<value>","label":"<label>"}, ...] for
                    select/multiselect/radio fields. Use the values from the form.
  - "constraint"  : an XLSForm XPath expression (e.g. regex or comparator)
                    ONLY when the source document states an explicit validation rule.
  - "constraintMessage" : { "<lang>": "<message>" } when a validation hint exists.
  - "relevant"    : an XLSForm XPath skip-logic expression ONLY when conditional
                    display is explicitly stated in the source.
  - "calculation" : an XPath expression for calculated fields.
  - "hidden"      : true when the field should not be shown to the user.

Section headers in the source document become "title" sentinels:
  { "type": "title", "text": "<section header text>", "style": "section" }
Insert a section sentinel BEFORE the first field of each section.

Output format:
{
  "fields": [ <FieldElement>, ... ],
  "detectedLanguage": "<BCP-47 code — e.g. en, fr, es, bg>",
  "detectedType"   : "<e.g. registration, assessment, intake, monitoring>",
  "confidence"     : <number 0..1>
}

Rules:
- Output JSON ONLY. No markdown. No explanation text.
- Do NOT invent fields that are not present in the source.
- Use snake_case keys derived from the field label (English transliteration when
  the source is not English).
- For "select" / "multiselect" / "radio" fields, list the choices in the order
  they appear in the source. Each choice value should be a lowercase English slug.
- When a field is clearly multi-line free text, use "textarea"; otherwise "text".
- Phone numbers → "text" with constraint regex when stated.
- National IDs / document numbers → "text".
- Yes/No questions → "radio" with options [{"value":"yes","label":"Yes"},{"value":"no","label":"No"}].
- Date-only fields → "datetime" with showTime: false.
- Date+time fields → "datetime" with showTime: true.
- Set "confidence" honestly: ≥0.85 for a clean typed form; ≤0.6 for a blurry scan.
`.trim();

export interface AnalyzeInput {
  /** Extracted plain text from the document (mammoth / pdf-parse output). */
  documentText: string;
  /** MIME type of the source document, e.g. "application/pdf". */
  mimeType: string;
  /** Project target languages, e.g. ["en","fr","es","bg"]. */
  projectLanguages: string[];
  /** Default/primary language code, e.g. "en". */
  defaultLanguage: string;
}

export function userPrompt(input: AnalyzeInput): string {
  const langHint =
    input.projectLanguages.length > 0
      ? `\nProject languages: ${input.projectLanguages.join(', ')}. Default language: ${input.defaultLanguage}.`
      : '';
  return `
Source document (${input.mimeType}):${langHint}

--- DOCUMENT TEXT START ---
${input.documentText.slice(0, 40_000)}
--- DOCUMENT TEXT END ---

Analyse the document above and return the JSON schema as specified.
`.trim();
}

// Output Zod schema — validated in the worker before persisting to the DB.
// The model emits validation flags (required/constraint/relevant/…) at the top
// level; the worker's `normalizeFieldElements` coerces them under `validators`.
const fieldElementSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('title'),
    text: z.string().min(1).max(500),
    style: z.literal('section'),
  }),
  z.object({
    type: z.enum([
      'text', 'textarea', 'number', 'select', 'multiselect',
      'radio', 'checkbox', 'datetime', 'message', 'upload',
      'rating', 'calculate', 'hidden',
    ]),
    key: z.string().min(1).max(100).regex(/^[a-z0-9_]+$/),
    label: z.string().min(1).max(500),
    required: z.boolean().optional(),
    options: z.array(z.object({
      value: z.string().min(1).max(200),
      label: z.string().min(1).max(500),
    })).optional(),
    constraint: z.string().max(2000).optional(),
    constraintMessage: z.record(z.string()).optional(),
    relevant: z.string().max(2000).optional(),
    calculation: z.string().max(2000).optional(),
    hidden: z.boolean().optional(),
    showTime: z.boolean().optional(),
    step: z.number().optional(),
    maxFractionDigits: z.number().optional(),
    catalogCode: z.string().max(100).optional(),
  }),
]);

export const outputSchema = z.object({
  fields: z.array(fieldElementSchema).min(1).max(1000),
  detectedLanguage: z.string().min(2).max(10),
  detectedType: z.string().min(1).max(100),
  confidence: z.number().min(0).max(1),
});
export type AnalyzeOutput = z.infer<typeof outputSchema>;

export const meta = {
  surface: 'form-engine-analyze',
  promptId: 'P-FE-1',
  // Documentation only — the worker resolves the real model from AI_MODEL.
  // A vision-capable model is required for image documents.
  model: 'claude-opus-4-7',
  maxInputTokens: 40_000,
  maxOutputTokens: 8_000,
  maxRetries: 2,
} as const;
