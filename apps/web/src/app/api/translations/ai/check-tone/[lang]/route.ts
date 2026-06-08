/**
 * POST /api/translations/ai/check-tone/[lang] — enqueue tone job for `lang`.
 */
import { randomUUID } from 'node:crypto';
import { withAuth } from '@/server/http/with-auth';
import { json, error } from '@/server/http/response';
import { AiCheckToneParams } from '@/server/http/schemas/translations';
import { checkAiConfigured } from '../../_guard';
import { enqueueCheckTone } from '@/server/queues/translation-ai.queue';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const POST = withAuth<{ lang: string }>(
  async ({ ctx, params }) => {
    const guard = checkAiConfigured();
    if (guard) return guard;
    const parsed = AiCheckToneParams.safeParse(params);
    if (!parsed.success) return error(400, 'invalid_lang');
    const batchId = randomUUID();
    const job = await enqueueCheckTone({ batchId, lang: parsed.data.lang, userId: ctx.user?.id ?? 'system' });
    return json({ batchId, jobId: job.id ?? batchId });
  },
  { roles: ['admin', 'developer'] },
);
