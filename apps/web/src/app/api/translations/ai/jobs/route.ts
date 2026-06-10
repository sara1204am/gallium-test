/**
 * POST /api/translations/ai/jobs
 *
 * Single enqueue dispatcher for every ASYNCHRONOUS (BullMQ) AI capability.
 * Replaces the old per-capability enqueue routes:
 *   generate (batch), check-placeholders, check-tone (POST trigger),
 *   run-all-checks.
 *
 * Body: `{ kind: 'generate-batch'|'check-placeholders'|'check-tone'|'run-all-checks', ...payload }`.
 * Returns `{ batchId, jobId }` (generate-batch also returns `count`).
 *
 * All kinds require the AI key → gated behind the shared 503 guard.
 */
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { withAuth } from '@/server/http/with-auth';
import { json, error } from '@/server/http/response';
import {
  enqueueGenerateTranslations,
  enqueueCheckPlaceholders,
  enqueueCheckTone,
  enqueueRunAllChecks,
} from '@/server/queues/translation-ai.queue';
import { checkAiConfigured } from '../_guard';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const JobKindSchema = z.enum([
  'generate-batch',
  'check-placeholders',
  'check-tone',
  'run-all-checks',
]);

const KindEnvelope = z.object({ kind: JobKindSchema }).passthrough();

const GenerateBatchBody = z
  .object({
    kind: z.literal('generate-batch'),
    keyIds: z.array(z.string().min(1).max(50)).min(1).max(2000),
    targetLangs: z.array(z.string().min(2).max(16)).min(1).max(32),
  })
  .strict();

const CheckToneBody = z
  .object({ kind: z.literal('check-tone'), lang: z.string().min(2).max(16) })
  .strict();

export const POST = withAuth(
  async ({ req, ctx }) => {
    const guard = checkAiConfigured();
    if (guard) return guard;

    const body = (await req.json().catch(() => null)) as unknown;
    const envelope = KindEnvelope.safeParse(body);
    if (!envelope.success) return error(400, 'invalid_body', envelope.error.flatten());

    const userId = ctx.user?.id ?? 'system';
    const { kind } = envelope.data;

    if (kind === 'generate-batch') {
      const parsed = GenerateBatchBody.safeParse(body);
      if (!parsed.success) return error(400, 'invalid_body', parsed.error.flatten());
      const pairs: Array<{ keyId: string; targetLang: string }> = [];
      for (const keyId of parsed.data.keyIds) {
        for (const targetLang of parsed.data.targetLangs) pairs.push({ keyId, targetLang });
      }
      if (pairs.length === 0) return error(400, 'no_pairs');
      const batchId = randomUUID();
      const job = await enqueueGenerateTranslations({ batchId, pairs, userId });
      return json({ batchId, jobId: job.id ?? batchId, count: pairs.length });
    }

    if (kind === 'check-tone') {
      const parsed = CheckToneBody.safeParse(body);
      if (!parsed.success) return error(400, 'invalid_lang');
      const batchId = randomUUID();
      const job = await enqueueCheckTone({ batchId, lang: parsed.data.lang, userId });
      return json({ batchId, jobId: job.id ?? batchId });
    }

    if (kind === 'check-placeholders') {
      const batchId = randomUUID();
      const job = await enqueueCheckPlaceholders({ batchId, userId });
      return json({ batchId, jobId: job.id ?? batchId });
    }

    // run-all-checks
    const batchId = randomUUID();
    const job = await enqueueRunAllChecks({ batchId, userId });
    return json({ batchId, jobId: job.id ?? batchId });
  },
  { roles: ['admin', 'developer'] },
);
