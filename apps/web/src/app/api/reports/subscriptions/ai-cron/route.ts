import { withAuth } from '@/server/http/with-auth';
import { json, error } from '@/server/http/response';
import { consumeRateLimit } from '@/server/http/rate-limit';
import { redis } from '@/server/redis';
import { cachedComplete } from '@/server/ai/reports-ai-cache';
import { systemPrompt, userPrompt, outputSchema } from '@/server/ai/prompts/subscription-cron';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// Natural-language → CRON for the subscription schedule step.
export const POST = withAuth(async ({ req, claims }) => {
  await consumeRateLimit(redis, { name: 'reports:subscriptions:ai-cron', points: 15, duration: 60 }, claims.sub);

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return error(400, 'invalid_json_body');
  }

  const { prompt, timezone } = body as { prompt?: string; timezone?: string };
  if (!prompt?.trim()) {
    return error(400, 'missing_required_fields', { fields: ['prompt'] });
  }

  try {
    const text = await cachedComplete({
      feature: 'reports:cron',
      system: systemPrompt,
      user: userPrompt({ prompt, timezone }),
      json: true,
      maxTokens: 200,
      log: { userId: claims.sub, officeId: claims.officeIds?.[0] },
    });

    const raw = text.trim()
      .replace(/^```(?:json)?\s*/i, '')
      .replace(/\s*```\s*$/i, '');

    const validated = outputSchema.parse(JSON.parse(raw));
    return json(validated);
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'AI cron generation failed';
    return error(500, 'ai_cron_failed', msg);
  }
}, { csrf: false, roles: [] });
