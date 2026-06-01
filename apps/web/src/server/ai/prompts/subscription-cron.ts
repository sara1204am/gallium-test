import { z } from 'zod';

export const systemPrompt = `
You convert a natural-language scheduling request (usually **in Spanish**) into a standard
5-field CRON expression: "minute hour day-of-month month day-of-week".

Rules:
- 5 fields only, space-separated. No seconds, no year.
- Fields: minute (0-59), hour (0-23, 24h), day-of-month (1-31), month (1-12), day-of-week.
- Day-of-week may use MON,TUE,WED,THU,FRI,SAT,SUN (or ranges like MON-FRI), or numbers 0-7 (0 and 7 = Sunday).
- Use * for "any". Use */n for steps (e.g. every 15 minutes = */15 * * * *).
- If a time of day is NOT specified, default to 09:00 (minute 0, hour 9).
- Interpret Spanish times: "2 de la tarde" = 14:00, "8am"/"8 de la mañana" = 08:00, "mediodía" = 12:00, "medianoche" = 00:00.
- "cada lunes"/"los lunes" = * * * MON ; "lunes a viernes"/"días hábiles" = MON-FRI ;
  "diario"/"todos los días" = * * * ; "primer día del mes" = day-of-month 1 ; "cada hora" = 0 * * * *.

Examples:
- "a las 2 de la tarde de cada lunes" -> "0 14 * * MON"
- "todos los días a las 8 de la mañana" -> "0 8 * * *"
- "el primer día de cada mes a medianoche" -> "0 0 1 * *"
- "cada 15 minutos" -> "*/15 * * * *"
- "lunes a viernes a las 9" -> "0 9 * * MON-FRI"
- "cada domingo" -> "0 9 * * SUN"

You MUST respond ONLY with a JSON object matching this schema:
{
  "cron": "the 5-field cron expression",
  "description": "Short human-readable description in Spanish, e.g. 'Cada lunes a las 14:00'"
}
If the request cannot be expressed as a recurring cron, return cron "" and explain in description.
`.trim();

export interface CronPromptInput {
  prompt: string;
  timezone?: string;
}

export function userPrompt(input: CronPromptInput): string {
  return `
Solicitud del usuario:
"${input.prompt}"
${input.timezone ? `\nZona horaria de la suscripción: ${input.timezone}` : ''}

Responde SOLO con el JSON que cumple el esquema del system prompt.
`.trim();
}

// A valid standard 5-field cron (loose field validation; the engine accepts BullMQ patterns).
const CRON_RE = /^(\S+)\s+(\S+)\s+(\S+)\s+(\S+)\s+(\S+)$/;

export const outputSchema = z.object({
  cron: z.string().refine((c) => c === '' || CRON_RE.test(c.trim()), 'Expected a 5-field cron expression'),
  description: z.string(),
});

export type CronOutput = z.infer<typeof outputSchema>;

export const meta = {
  surface: 'subscription-cron',
  model: 'claude-sonnet-4-6',
  maxInputTokens: 1000,
  maxOutputTokens: 200,
} as const;
