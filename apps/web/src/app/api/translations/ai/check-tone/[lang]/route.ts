/**
 * POST /api/translations/ai/check-tone/[lang] — enqueue tone job for `lang`.
 * GET  /api/translations/ai/check-tone/[lang] — read the latest tone result
 *      from the Redis tone cache (written by the `check-tone` worker job).
 *      Surfaces results directly to `ToneConsistencyDialog` without a
 *      historical report row (the `translation_ai_report` model was removed).
 */
import { randomUUID } from 'node:crypto';
import { withAuth } from '@/server/http/with-auth';
import { json, error } from '@/server/http/response';
import { AiCheckToneParams } from '@/server/http/schemas/translations';
import { checkAiConfigured } from '../../_guard';
import { enqueueCheckTone } from '@/server/queues/translation-ai.queue';
import { getToneCache } from '@/server/services/translations/ai/bulk-review-store';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const POST = withAuth<{ lang: string }>(
  async ({ ctx, params }) => {
    const guard = checkAiConfigured();
    if (guard) return guard;
    const parsed = AiCheckToneParams.safeParse(params);
    if (!parsed.success) return error(400, 'invalid_lang');
    const batchId = randomUUID();
    const job = await enqueueCheckTone({
      batchId,
      lang: parsed.data.lang,
      userId: ctx.user?.id ?? 'system',
    });
    return json({ batchId, jobId: job.id ?? batchId });
  },
  { roles: ['admin', 'developer'] },
);

export const GET = withAuth<{ lang: string }>(
  async ({ ctx, params }) => {
    const parsed = AiCheckToneParams.safeParse(params);
    if (!parsed.success) return error(400, 'invalid_lang');
    const tone = await getToneCache(ctx.redis, parsed.data.lang);
    return json({ tone });
  },
  { roles: ['admin', 'developer'] },
);
