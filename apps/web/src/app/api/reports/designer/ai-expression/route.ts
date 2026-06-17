// [WIZ-EPIC] AI-assisted formula and condition builder for the designer.
import { withAuth } from '@/server/http/with-auth';
import { json, error } from '@/server/http/response';
import { consumeRateLimit } from '@/server/http/rate-limit';
import { redis } from '@/server/redis';
import { cachedComplete } from '@/server/ai/reports-ai-cache';
import { z } from 'zod';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const schema = z.object({
  type:     z.enum(['formula', 'condition']),
  prompt:   z.string().min(1).max(400),
  fields:   z.array(z.string()).max(60).default([]),
  dsAlias:  z.string().max(80).default('ds'),
});

const SYSTEM_FORMULA = `
Report formula AI. Convert Spanish natural language to report aggregate expressions.
Syntax: FUNC(alias.field) where alias is the datasource name provided.
Functions: SUM, COUNT, AVG, MAX, MIN, FIRST, LAST, CONCAT.
Arithmetic and nesting allowed: SUM(alias.amount) * 1.16
Respond ONLY with JSON: {"expression":"...","explanation":"..."}
`.trim();

const SYSTEM_CONDITION = `
Report condition AI. Convert Spanish natural language to boolean visibility expressions.
Syntax: {{field}} op value  OR  SUM(ds.field) op value  OR  special tokens (page, totalPages).
Operators: ===, !==, >, <, >=, <=.
Special tokens: page (page number), totalPages, currentDate.
Examples: {{activo}} === true  |  {{page}} === 1  |  SUM(ds.ingresos) > 0
Respond ONLY with JSON: {"expression":"...","explanation":"..."}
`.trim();

export const POST = withAuth(async ({ req, claims }) => {
  await consumeRateLimit(redis, { name: 'reports:designer:ai-expression', points: 20, duration: 60 }, claims.sub);

  let body: z.infer<typeof schema>;
  try { body = schema.parse(await req.json()); }
  catch { return error(400, 'invalid_body'); }

  const system = body.type === 'formula' ? SYSTEM_FORMULA : SYSTEM_CONDITION;
  const user = `Datasource alias: ${body.dsAlias}
Available fields: ${body.fields.join(', ') || '(none)'}
Request: "${body.prompt}"`;

  try {
    const text = await cachedComplete({ feature: `reports:expression:${body.type}`, system, user, json: true, maxTokens: 200, log: { userId: claims.sub, officeId: claims.officeIds?.[0] } });
    const raw = text.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```\s*$/i, '');
    const parsed = JSON.parse(raw) as { expression: string; explanation: string };
    return json({ expression: String(parsed.expression ?? ''), explanation: String(parsed.explanation ?? '') });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'AI expression failed';
    return error(500, 'ai_expression_failed', msg);
  }
}, { csrf: false, roles: [] });
