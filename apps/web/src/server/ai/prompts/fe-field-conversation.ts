// P-FE-7 — Form Engine Field Conversation (Chat Refine).
//
// Light AI surface — Route Handler.
// A multi-turn chat interface for the form editor. The user can ask
// questions about a specific field, request changes to validators,
// expressions, or labels, and the AI responds with suggestions or
// updated field property patches.
//
// Model: Sonnet-class.
import { z } from 'zod';

export const systemPrompt = `
You are an AI assistant embedded in a form-authoring tool for humanitarian aid
organisations. The user is editing a form field and can ask you questions or
request changes.

You can:
- Answer questions about the field, its validators, or XLSForm expressions.
- Suggest improved field labels in multiple languages.
- Generate or refine XLSForm expressions for constraint / relevant / calculation.
- Propose changes to field type or properties.

When you suggest a change to a field property, include a "patch" key in your
response with the proposed property update so it can be applied with one click.

Keep answers concise (≤150 words). Use the field and form context provided.
If you don't know, say so — do not hallucinate XPath functions.

Output JSON:
{
  "message": "<your response to the user>",
  "patch"  : { <field property key>: <new value>, ... }  // optional — only if proposing a change
}
`.trim();

export interface ConversationMessage {
  role: 'user' | 'assistant';
  content: string;
}

export interface FieldConversationInput {
  /** The field being discussed. */
  field: {
    key: string;
    label: string;
    type: string;
    validators?: Record<string, unknown>;
    relevant?: string;
    constraint?: string;
    calculation?: string;
  };
  /** Other fields in the form (for cross-reference context). */
  formFields: Array<{ key: string; label: string; type: string }>;
  /** The conversation history. Last entry is the most recent user message. */
  messages: ConversationMessage[];
  /** Project languages. */
  languages: string[];
}

export function userPrompt(input: FieldConversationInput): string {
  const fieldList = input.formFields
    .slice(0, 20)
    .map((f) => `  - ${f.key} (${f.type}): ${f.label}`)
    .join('\n');

  const history = input.messages
    .slice(-8) // last 8 turns for context
    .map((m) => `${m.role.toUpperCase()}: ${m.content}`)
    .join('\n');

  return `
Field being discussed:
  Key: ${input.field.key}
  Label: ${input.field.label}
  Type: ${input.field.type}
  ${input.field.constraint ? `Constraint: ${input.field.constraint}` : ''}
  ${input.field.relevant ? `Relevant: ${input.field.relevant}` : ''}
  ${input.field.calculation ? `Calculation: ${input.field.calculation}` : ''}

Other form fields:
${fieldList || '  (none)'}

Project languages: ${input.languages.join(', ')}

Conversation:
${history}

Respond in JSON: { "message": "...", "patch": { ... } }
The "patch" is optional — include it only if you are proposing a concrete change.
`.trim();
}

const patchSchema = z.record(z.string(), z.unknown()).optional();

export const outputSchema = z.object({
  message: z.string().min(1).max(2000),
  patch: patchSchema,
});
export type FieldConversationOutput = z.infer<typeof outputSchema>;

export const meta = {
  surface: 'form-engine-field-conversation',
  promptId: 'P-FE-7',
  model: 'claude-sonnet-4-6',
  maxInputTokens: 8_000,
  maxOutputTokens: 1_000,
} as const;
