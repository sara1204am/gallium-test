/**
 * POST /api/translations/ai/generate
 * Enqueue a batch generation job for { keyIds × targetLangs }.
 * Returns `{ batchId, jobId }` immediately; results land in Redis under
 * `tm:bulk-review:<batchId>` and surface via an AI_JOB_DONE notification.
 */
import { randomUUID } from 'node:crypto';
import { withAuth } from '@/server/http/with-auth';
import { json, error } from '@/server/http/response';
import { AiGenerateBatchBody } from '@/server/http/schemas/translations';
import { enqueueGenerateTranslations } from '@/server/queues/translation-ai.queue';
import { checkAiConfigured } from '../_guard';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const POST = withAuth(
  async ({ req, ctx }) => {
    const guard = checkAiConfigured();
    if (guard) return guard;
    const body = (await req.json().catch(() => null)) as unknown;
    const parsed = AiGenerateBatchBody.safeParse(body);
    if (!parsed.success) return error(400, 'invalid_body', parsed.error.flatten());
    const pairs: Array<{ keyId: string; targetLang: string }> = [];
    for (const keyId of parsed.data.keyIds) {
      for (const targetLang of parsed.data.targetLangs) pairs.push({ keyId, targetLang });
    }
    if (pairs.length === 0) return error(400, 'no_pairs');
    const batchId = randomUUID();
    const job = await enqueueGenerateTranslations({
      batchId,
      pairs,
      userId: ctx.user?.id ?? 'system',
    });
    return json({ batchId, jobId: job.id ?? batchId, count: pairs.length });
  },
  { roles: ['admin', 'developer'] },
);
