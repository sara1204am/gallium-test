/**
 * GET /api/translations/ai/shared-candidates/[batchId]
 * Returns the detect-shared job's results from Redis. Used by the
 * `ReviewCandidatesWizard` modal.
 */
import { withAuth } from '@/server/http/with-auth';
import { json, error } from '@/server/http/response';
import { getSharedCandidates } from '@/server/services/translations/ai/bulk-review-store';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = withAuth<{ batchId: string }>(
  async ({ ctx, params }) => {
    const batchId = params?.batchId;
    if (typeof batchId !== 'string') return error(400, 'invalid_batch_id');
    const payload = await getSharedCandidates(ctx.redis, batchId);
    if (!payload) return error(404, 'batch_not_found');
    return json(payload);
  },
  { roles: ['admin', 'developer'] },
);
