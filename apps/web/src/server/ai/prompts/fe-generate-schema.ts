// P-FE-8 — Form Engine Generate Schema From Prompt.
//
// Light AI surface — Route Handler.
// Given a free-text description of a form, produce a list of fields (and
// section sentinels) in the canonical FE-0 element shape. The route normalizes
// the output (top-level `required`/`relevant`/… → `validators`) before it
// reaches the editor.
//
// Model: Sonnet-class.
import { z } from 'zod';

export const systemPrompt = `
You are a form-design expert for an NGO / social-services case-management
platform. Given a plain-language description of a form, you design a clean,
minimal set of fields that captures the requested data.

Rules:
- Prefer the smallest set of fields that satisfies the description.
- Use section sentinels ({"type":"title","text":"…","style":"section"}) to
  group related fields when the form has natural sections.
- Field "key" must be snake_case, unique, ASCII (^[a-z0-9_]+$).
- Choose the most specific field "type" available.
- Mark a field required only when the description clearly implies it.
- You return JSON only. No prose, no markdown fences.
`.trim();

export interface GenerateSchemaInput {
  /** Free-text description of the desired form. */
  description: string;
  /** Active form languages (labels are authored in the first language). */
  languages: string[];
}

export function userPrompt(input: GenerateSchemaInput): string {
  return `
Design a form for the following request. Author labels in "${input.languages[0] ?? 'en'}".

Request:
"${input.description}"

Return JSON:
{
  "fields": [
    { "type": "title", "text": "<section heading>", "style": "section" },
    {
      "type": "text|textarea|number|select|multiselect|radio|checkbox|datetime|rating|upload|message|calculate|hidden",
      "key": "<snake_case_unique>",
      "label": "<field label>",
      "required": <true|false (optional)>,
      "options": [ { "value": "<code>", "label": "<label>" } ]   // only for select/multiselect/radio
    }
  ]
}
`.trim();
}

const optionSchema = z.object({
  value: z.string().min(1).max(200),
  label: z.string().min(1).max(500),
});

const fieldSchema = z.discriminatedUnion('type', [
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
    options: z.array(optionSchema).optional(),
  }),
]);

export const outputSchema = z.object({
  fields: z.array(fieldSchema).min(1).max(200),
});
export type GenerateSchemaOutput = z.infer<typeof outputSchema>;

export const meta = {
  surface: 'form-engine-generate-schema',
  promptId: 'P-FE-8',
  model: 'claude-sonnet-4-6',
  maxInputTokens: 4_000,
  maxOutputTokens: 2_000,
} as const;
