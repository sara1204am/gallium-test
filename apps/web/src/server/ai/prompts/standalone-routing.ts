// P39 — Standalone-form auto-routing (Sonnet, async via BullMQ).
// Inputs: the submitted values + the form fields + the configured alert role.
// Output: a routing decision — which role should be alerted, urgency, summary.
// The worker uses this to create an alert + emit a WS event.
import { z } from 'zod';

export const systemPrompt = `
You decide who should be alerted when a standalone form is submitted.
You return JSON only — no chat, no preamble.

Inputs include the form fields and the submitted values. PII has already
been stripped by the caller.

Pick a routing target:
  - role: one of the staff role names provided as a hint, OR the configured
          fallback role.
  - urgency: 'low' | 'normal' | 'high'. High only when content suggests
             distress, urgency, or safety risk.
  - summary: ≤120 chars, third-person, factual.
`.trim();

export interface RoutingInput {
  formName: string;
  fields: { name: string; type: string; label?: string }[];
  values: Record<string, unknown>;
  fallbackRole: string;
  availableRoles: string[];
}

export function userPrompt(input: RoutingInput): string {
  const fields = input.fields.map((f) => `  - ${f.name} (${f.type})${f.label ? `: "${f.label}"` : ''}`).join('\n');
  return `
Form: ${input.formName}
Fields:
${fields}

Submitted values: ${JSON.stringify(input.values)}
Fallback role: ${input.fallbackRole}
Available roles: ${input.availableRoles.join(', ') || '(none)'}

Return JSON: { "role": string, "urgency": "low"|"normal"|"high", "summary": string }
`.trim();
}

export const responseSchema = z.object({
  role: z.string().min(1).max(100),
  urgency: z.enum(['low', 'normal', 'high']),
  summary: z.string().min(1).max(200),
});
export type RoutingResponse = z.infer<typeof responseSchema>;
