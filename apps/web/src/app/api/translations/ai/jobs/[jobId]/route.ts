/**
 * GET /api/translations/ai/jobs/[jobId]
 * Status + progress + (when done) `batchId` so the client can fetch results.
 */
import { withAuth } from '@/server/http/with-auth';
import { json, error } from '@/server/http/response';
import { getTranslationAiJob } from '@/server/queues/translation-ai.queue';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = withAuth<{ jobId: string }>(
  async ({ params }) => {
    const jobId = params?.jobId;
    if (typeof jobId !== 'string') return error(400, 'invalid_job_id');
    const job = await getTranslationAiJob(jobId);
    if (!job) return error(404, 'job_not_found');
    const state = await job.getState();
    const progress = job.progress;
    const batchId =
      job.data && typeof job.data === 'object' && 'batchId' in job.data
        ? (job.data as { batchId?: string }).batchId
        : undefined;
    const kind =
      job.data && typeof job.data === 'object' && 'kind' in job.data
        ? (job.data as { kind?: string }).kind
        : undefined;
    return json({
      jobId: job.id,
      state,
      progress: typeof progress === 'number' ? progress : 0,
      kind,
      batchId: batchId ?? null,
      finishedOn: job.finishedOn ?? null,
      failedReason: job.failedReason ?? null,
    });
  },
  { roles: ['admin', 'developer'] },
);
