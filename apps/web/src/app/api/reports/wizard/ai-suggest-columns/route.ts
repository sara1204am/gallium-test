import { withAuth } from '@/server/http/with-auth';
import { json, error } from '@/server/http/response';
import { consumeRateLimit } from '@/server/http/rate-limit';
import { redis } from '@/server/redis';
import { cachedComplete } from '@/server/ai/reports-ai-cache';
import { systemPrompt, userPrompt, outputSchema } from '@/server/ai/prompts/wizard-column-suggest';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const POST = withAuth(async ({ req, claims }) => {
  // Rate limit: 10 calls per minute
  await consumeRateLimit(redis, { name: 'reports:wizard:ai-suggest-columns', points: 10, duration: 60 }, claims.sub);

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return error(400, 'invalid_json_body');
  }

  // Expect: { columns: Array<{ key, label, type }>, sampleData: Array<Record<string, unknown>> }
  const parsedBody = body as {
    columns?: Array<{ key: string; label: string; type: string }>;
    sampleData?: Record<string, unknown>[];
  };

  if (!parsedBody.columns || !parsedBody.sampleData) {
    return error(400, 'missing_required_fields', { fields: ['columns', 'sampleData'] });
  }

  try {
    const user = userPrompt({
      columns: parsedBody.columns,
      sampleData: parsedBody.sampleData,
    });

    const text = await cachedComplete({
      feature: 'reports:column-suggest',
      system: systemPrompt,
      user,
      json: true,
      maxTokens: 1000,
      log: { userId: claims.sub, officeId: claims.officeIds?.[0] },
    });

    const parsedJson = JSON.parse(text);
    const validated = outputSchema.parse(parsedJson);

    return json(validated);
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'AI suggestions failed';
    return error(500, 'ai_suggestions_failed', { details: msg });
  }
}, { csrf: false, roles: [] });
