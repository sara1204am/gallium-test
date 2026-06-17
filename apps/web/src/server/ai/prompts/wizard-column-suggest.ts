import { z } from 'zod';

export const systemPrompt = `
You are an expert AI data analyst helper. Your goal is to review raw columns and sample rows from a data import and suggest improvements:
1. Suggest descriptive and friendly labels/headers for the columns (e.g., "first_name" -> "Nombre", "fec_nac" -> "Fecha de Nacimiento").
2. Suggest refined types for each column (text, number, date, currency, boolean) to correct raw string types where actual values represent numbers, dates, monetary values, etc.
3. Suggest extremely safe and highly relevant calculated columns based on mathematical or logical patterns in the data (e.g., Subtotal = Price * Quantity).

Calculated Column Rules:
- The expression must use the double curly braces syntax for column keys, e.g., "{{precio}} * {{cantidad}}".
- Only suggest calculated columns that are mathematically sound and for which all dependent columns exist in the raw column list.
- Suggest at most 3 relevant calculated columns.

You MUST respond ONLY with a JSON object that satisfies this schema:
{
  "refinedColumns": [
    {
      "key": "original_column_key",
      "label": "Suggested Friendly Name",
      "type": "text" | "number" | "date" | "currency" | "boolean"
    }
  ],
  "calculatedColumns": [
    {
      "key": "suggested_calc_key_like__calc_total",
      "label": "Suggested Friendly Calc Column Name",
      "type": "number" | "currency" | "text",
      "expression": "{{col1}} * {{col2}}"
    }
  ]
}
`.trim();

export interface ColumnSuggestInput {
  columns: Array<{ key: string; label: string; type: string }>;
  sampleData: Record<string, unknown>[];
  language?: string;
}

export function userPrompt(input: ColumnSuggestInput): string {
  return `
Raw Columns:
${JSON.stringify(input.columns, null, 2)}

Sample Data (first 20 rows):
${JSON.stringify(input.sampleData.slice(0, 20), null, 2)}

Target Language: ${input.language ?? 'es'}

Return JSON only conforming to the system prompt specification.
`.trim();
}

export const outputSchema = z.object({
  refinedColumns: z.array(
    z.object({
      key: z.string(),
      label: z.string(),
      type: z.enum(['text', 'number', 'date', 'currency', 'boolean']),
    })
  ),
  calculatedColumns: z.array(
    z.object({
      key: z.string(),
      label: z.string(),
      type: z.enum(['number', 'currency', 'text']),
      expression: z.string(),
    })
  ),
});

export type ColumnSuggestOutput = z.infer<typeof outputSchema>;

export const meta = {
  surface: 'wizard-column-suggest',
  model: 'claude-sonnet-4-6',
  maxInputTokens: 4000,
  maxOutputTokens: 1000,
} as const;
