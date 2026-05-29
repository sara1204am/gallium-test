/**
 * POST /api/translations/ai/run-all-checks — enqueue fan-out job.
 */
import { randomUUID } from 'node:crypto';
import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { enqueueRunAllChecks } from '@/server/queues/translation-ai.queue';
import { checkAiConfigured } from '../_guard';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const POST = withAuth(
  async ({ ctx }) => {
    const guard = checkAiConfigured();
    if (guard) return guard;
    const batchId = randomUUID();
    const job = await enqueueRunAllChecks({ batchId, userId: ctx.user?.id ?? 'system' });
    return json({ batchId, jobId: job.id ?? batchId });
  },
  { roles: ['admin', 'developer'] },
);
