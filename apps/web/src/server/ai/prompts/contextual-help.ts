// Contextual Help prompt (P-CH, Tier 3).
// Powers the ? panel per module. Given a module name and user question,
// returns a concise help response grounded in what the module does.
import { z } from 'zod';

const MODULE_DESCRIPTIONS: Record<string, string> = {
  beneficiaries:
    'Manage beneficiary records: create, update, search, attach documents (DMS), view consents, alerts, and audit history.',
  offices:
    'Configure offices: name, address, type, AI capability overrides per office.',
  users:
    'Manage staff user accounts: roles, permissions (Casbin), invite, deactivate, change password.',
  reports:
    'Build and run parameterised reports: select a template, set filters, export as HTML, CSV, XLSX or PDF.',
  library:
    'Publish and browse knowledge articles. Attach to beneficiary records, track reading progress, Q&A via AI.',
  catalogs:
    'Manage controlled vocabulary: cascading dropdown values used across forms (gender, city, etc.).',
  alerts:
    'Create timed or rule-based notifications delivered to staff or offices.',
  dms:
    'Document Management System: upload, preview, tag, and attach files to beneficiary records.',
  settings:
    'System-wide settings: themes, AI toggles, retention policies, integrations.',
  'data-browser':
    'Tabular view of any entity with filtering, sorting, column selection, and bulk export.',
};

export const systemPrompt = `
You are the in-app assistant for Gallium, a beneficiary-management platform.
You help staff understand how to use a specific module.
You answer concisely (≤4 sentences). You do not fabricate features.
If the question is out of scope for the module, say so briefly.
You respond in the same language as the user's question.
`.trim();

export interface ContextualHelpInput {
  module: string;
  question: string;
  language?: string;
}

export function userPrompt(input: ContextualHelpInput): string {
  const desc = MODULE_DESCRIPTIONS[input.module] ?? `the "${input.module}" module`;
  return `
Module: ${input.module}
Module description: ${desc}
User question: ${input.question}

Reply in ${input.language ?? 'en'}. Be concise and practical.
`.trim();
}

export const outputSchema = z.object({
  answer: z.string().min(1).max(2000),
  relatedActions: z.array(z.string().max(80)).max(3).optional(),
});
export type ContextualHelpOutput = z.infer<typeof outputSchema>;

export const meta = {
  surface: 'contextual-help',
  model: 'claude-sonnet-4-6',
  maxInputTokens: 1000,
  maxOutputTokens: 300,
} as const;
