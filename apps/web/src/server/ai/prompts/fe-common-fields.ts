// P-FE-4 — Form Engine Common-Fields Analysis.
//
// Light AI surface — Route Handler.
// Analyses multiple form schemas and suggests which fields should be promoted
// to the "General Information" (role='common-fields') master form because
// they appear repeatedly across forms in the same component.
//
// Model: Sonnet-class.
import { z } from 'zod';

export const systemPrompt = `
You are an expert in humanitarian form design. You analyse a set of form
schemas (field lists) and identify fields that are semantically equivalent
across multiple forms — i.e. fields that ask for the same information
(e.g. beneficiary name, date of birth, case number).

You return a JSON array of suggested common fields. Each entry is a field
that should be promoted to the "General Information" shared form so other
forms can pre-fill from it.

Output JSON only. No prose, no fences.
`.trim();

export interface CommonFieldsInput {
  /** Array of form schemas, each with a form ID and its field list. */
  forms: Array<{
    formId: string;
    title: string;
    fields: Array<{ key: string; label: string; type: string }>;
  }>;
  /** Languages used in the project. */
  languages: string[];
}

export function userPrompt(input: CommonFieldsInput): string {
  const formSummaries = input.forms.map((f) => {
    const fieldList = f.fields
      .filter((fld) => fld.type !== 'title')
      .slice(0, 50)
      .map((fld) => `  - ${fld.key} (${fld.type}): ${fld.label}`)
      .join('\n');
    return `Form "${f.title}" (${f.formId}):\n${fieldList}`;
  });

  return `
Analyse these ${input.forms.length} form(s) and identify fields that appear
semantically equivalent across 2 or more forms. These are candidates for
the shared "General Information" form.

${formSummaries.join('\n\n')}

Return JSON:
{
  "suggestedCommonFields": [
    {
      "key"        : "<suggested common key>",
      "label"      : "<label text>",
      "type"       : "<field type>",
      "appearsIn"  : ["<formId>", ...],
      "sourceKeys" : { "<formId>": "<original key>", ... },
      "confidence" : <number 0..1>
    },
    ...
  ]
}
`.trim();
}

const suggestedField = z.object({
  key: z.string().min(1).max(100),
  label: z.string().min(1).max(500),
  type: z.string().min(1).max(50),
  appearsIn: z.array(z.string()),
  sourceKeys: z.record(z.string(), z.string()),
  confidence: z.number().min(0).max(1),
});

export const outputSchema = z.object({
  suggestedCommonFields: z.array(suggestedField).max(100),
});
export type CommonFieldsOutput = z.infer<typeof outputSchema>;

export const meta = {
  surface: 'form-engine-common-fields',
  promptId: 'P-FE-4',
  model: 'claude-sonnet-4-6',
  maxInputTokens: 8_000,
  maxOutputTokens: 3_000,
} as const;
