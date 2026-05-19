// Anomaly Detection prompt (P-AD, Tier 3).
// Detects suspicious patterns in a set of form field values before save.
// Primary use-case: duplicate / conflicting beneficiary identifiers.
import { z } from 'zod';

export const systemPrompt = `
You are a data-quality guardian for a beneficiary-management system.
You receive a map of field values and a list of potential conflicts found in the database.
You return a JSON list of warnings — only real anomalies, no false positives.
Keep each warning under 120 characters.
You do not suggest corrections; you only flag issues for staff review.
`.trim();

export interface AnomalyDetectInput {
  entityType: string;
  fields: Record<string, unknown>;
  /** Conflicts pre-fetched from the DB (e.g. same nationalId, same email). */
  conflicts: Array<{ field: string; existingId: string; existingLabel?: string }>;
  language?: string;
}

export function userPrompt(input: AnomalyDetectInput): string {
  return `
Entity type: ${input.entityType}
Current field values: ${JSON.stringify(input.fields)}
Database conflicts found: ${JSON.stringify(input.conflicts)}

Return JSON: { "warnings": [ { "field": string, "message": string, "severity": "low"|"medium"|"high" } ] }
Omit warnings array if no anomalies detected.
Language: ${input.language ?? 'en'}
`.trim();
}

export const outputSchema = z.object({
  warnings: z
    .array(
      z.object({
        field: z.string().max(100),
        message: z.string().max(200),
        severity: z.enum(['low', 'medium', 'high']),
      }),
    )
    .max(10)
    .optional(),
});
export type AnomalyDetectOutput = z.infer<typeof outputSchema>;

export const meta = {
  surface: 'anomaly-detect',
  model: 'claude-sonnet-4-6',
  maxInputTokens: 2000,
  maxOutputTokens: 400,
} as const;
