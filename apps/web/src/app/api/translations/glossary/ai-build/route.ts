/**
 * POST /api/translations/glossary/ai-build — enqueue glossary builder job.
 *      Returns `{ batchId, jobId }`. Poll via /ai/jobs/[jobId], then read the
 *      candidates from `/api/translations/glossary/ai-build/[batchId]`.
 */
import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { GlossaryAiBuildService } from '@/server/services/translations/ai/glossary-ai-build.service';
import { checkAiConfigured } from '../../ai/_guard';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const POST = withAuth(
  async ({ ctx }) => {
    const guard = checkAiConfigured();
    if (guard) return guard;
    const out = await new GlossaryAiBuildService(ctx).enqueue();
    return json(out);
  },
  { roles: ['admin', 'developer'] },
);
