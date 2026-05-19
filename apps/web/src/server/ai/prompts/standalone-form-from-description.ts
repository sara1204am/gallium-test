// P38 — Standalone form-from-description (Sonnet).
// Takes a natural-language ask and returns a full form_definition.fields
// payload + a suggested slug, name, and description. The service validates
// every field shape before persisting.
import { z } from 'zod';

const ALLOWED_TYPES = [
  'text', 'textarea', 'number', 'email', 'phone', 'date', 'datetime',
  'select', 'multiselect', 'radio', 'checkbox', 'switch',
  'file', 'image', 'signature',
] as const;

export const systemPrompt = `
You generate a complete form schema from a natural-language description.
You return JSON only — no chat, no preamble.

Shape:
{
  "slug": kebab-case unique slug,
  "name": short display name,
  "description": 1-2 sentence description,
  "fields": [
    {
      "name": camelCaseIdentifier,
      "type": one of: text, textarea, number, email, phone, date, datetime,
                       select, multiselect, radio, checkbox, switch, file, image, signature,
      "label": user-facing label,
      "required": boolean,
      "placeholder"?: string,
      "help"?: string,
      "options"?: [{ value: string, label: string }]    // for select/multiselect/radio
    }
  ],
  "suggestedAlertRole"?: string    // a role string like "intake" or "admin" if the form clearly needs routing
}

Rules:
  - 4-15 fields. Cover the user's stated intent without padding.
  - The first field is typically a name/identifier.
  - Pair selects with a small options[] (≤8 options).
  - Use "required": true only when the field is essential (e.g. contact, primary subject).
`.trim();

export interface FormFromDescriptionInput {
  description: string;
}

export function userPrompt(input: FormFromDescriptionInput): string {
  return `Description:\n${input.description}\n\nReturn the JSON schema.`;
}

const fieldSchema = z.object({
  name: z.string().min(1).max(100).regex(/^[a-zA-Z_][a-zA-Z0-9_]*$/),
  type: z.enum(ALLOWED_TYPES),
  label: z.string().min(1).max(200),
  required: z.boolean().optional().default(false),
  placeholder: z.string().max(200).optional(),
  help: z.string().max(1000).optional(),
  options: z.array(z.object({ value: z.string().min(1).max(100), label: z.string().min(1).max(200) })).max(20).optional(),
});

export const responseSchema = z.object({
  slug: z.string().min(1).max(100).regex(/^[a-z][a-z0-9-]*$/),
  name: z.string().min(1).max(150),
  description: z.string().max(1000).optional(),
  fields: z.array(fieldSchema).min(1).max(30),
  suggestedAlertRole: z.string().max(100).optional(),
});
export type FormFromDescriptionResponse = z.infer<typeof responseSchema>;
