// [WIZ-EPIC]
import { withAuth } from '@/server/http/with-auth';
import { json, error } from '@/server/http/response';
import { consumeRateLimit } from '@/server/http/rate-limit';
import { redis } from '@/server/redis';
import { cachedComplete } from '@/server/ai/reports-ai-cache';
import { systemPrompt, userPrompt, outputSchema } from '@/server/ai/prompts/wizard-calc-expression';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const POST = withAuth(async ({ req, claims }) => {
  // Rate limit: 15 calls per minute
  await consumeRateLimit(redis, { name: 'reports:wizard:ai-calc-expression', points: 15, duration: 60 }, claims.sub);

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return error(400, 'invalid_json_body');
  }

  // Expect: { prompt: string, columns: Array<{ key, label, type }>, sampleData: Array<Record<string, unknown>> }
  const parsedBody = body as {
    prompt?: string;
    columns?: Array<{ key: string; label: string; type: string }>;
    sampleData?: Record<string, unknown>[];
  };

  if (!parsedBody.prompt || !parsedBody.columns) {
    return error(400, 'missing_required_fields', { fields: ['prompt', 'columns'] });
  }

  try {
    const user = userPrompt({
      prompt: parsedBody.prompt,
      columns: parsedBody.columns,
      sampleData: parsedBody.sampleData ?? [],
    });

    const text = await cachedComplete({
      feature: 'reports:calc-expression',
      system: systemPrompt,
      user,
      json: true,
      maxTokens: 500,
      log: { userId: claims.sub, officeId: claims.officeIds?.[0] },
    });

    // Strip markdown code fences that some models add despite the system prompt
    const raw = text.trim()
      .replace(/^```(?:json)?\s*/i, '')
      .replace(/\s*```\s*$/i, '');

    const parsedJson = JSON.parse(raw);
    const validated = outputSchema.parse(parsedJson);

    return json(validated);
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'AI calc expression failed';
    return error(500, 'ai_calc_expression_failed', msg);
  }
}, { csrf: false, roles: [] });
