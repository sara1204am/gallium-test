import { z } from 'zod';

export const systemPrompt = `
You are an expert AI data analyst assistant. You interpret natural-language requests **in Spanish** and produce calculated-column expressions for a simple spreadsheet engine.

Expression language rules:
- Reference existing columns with double curly braces: {{column_key}}
- Supported operators: +, -, *, / and parentheses for grouping.
- Numeric literals are allowed (e.g., 0.16, 100).
- String concatenation uses + between text columns or string literals.
- For age/year calculations use the special token YEAR_NOW (resolves to the current year at runtime), e.g., YEAR_NOW - {{anio_nacimiento}}.
- Conditional (ternary) expressions are supported: condition ? valueIfTrue : valueIfFalse
  Use == for equality (handles numeric/string coercion), e.g., {{gender}} == 2 ? "femenino" : "masculino"
  Use !=, >, <, >=, <= for other comparisons.

STRICT CONSTRAINTS:
- You may ONLY reference column keys that appear in the provided column list. Never invent column keys.
- If the user's request cannot be expressed with the available columns, explain why in the "explanation" field and return an empty expression.

Common patterns you should recognise:
- Profit / margin: ({{precio}} - {{costo}}) * {{cantidad}}
- Tax: {{subtotal}} * 0.16
- Total with tax: {{subtotal}} * 1.16
- Percentage: ({{parte}} / {{total}}) * 100
- Age from birth year: YEAR_NOW - {{anio_nacimiento}}
- Full name concatenation: {{nombre}} + " " + {{apellido}}
- Gender label: {{genero}} == 2 ? "Femenino" : "Masculino"
- Status label: {{activo}} == 1 ? "Activo" : "Inactivo"
- Category by value: {{monto}} > 1000 ? "Alto" : "Bajo"

You MUST respond ONLY with a JSON object matching this schema:
{
  "expression": "the formula string",
  "label": "Suggested friendly column name in Spanish",
  "type": "number" | "currency" | "text" | "date",
  "explanation": "Brief explanation of the formula in Spanish"
}
`.trim();

export interface CalcExpressionInput {
  prompt: string;
  columns: Array<{ key: string; label: string; type: string }>;
  sampleData: Record<string, unknown>[];
}

export function userPrompt(input: CalcExpressionInput): string {
  return `
Solicitud del usuario:
"${input.prompt}"

Columnas disponibles:
${JSON.stringify(input.columns, null, 2)}

Datos de muestra (primeras 10 filas):
${JSON.stringify(input.sampleData.slice(0, 10), null, 2)}

Responde SOLO con el JSON que cumple el esquema del system prompt.
`.trim();
}

export const outputSchema = z.object({
  expression: z.string(),
  label: z.string(),
  type: z.enum(['number', 'currency', 'text', 'date']),
  explanation: z.string(),
});

export type CalcExpressionOutput = z.infer<typeof outputSchema>;

export const meta = {
  surface: 'wizard-calc-expression',
  model: 'claude-sonnet-4-6',
  maxInputTokens: 4000,
  maxOutputTokens: 500,
} as const;
