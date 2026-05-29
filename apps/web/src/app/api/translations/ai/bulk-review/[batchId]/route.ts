/**
 * GET  /api/translations/ai/bulk-review/[batchId] — get pending results from Redis.
 * POST /api/translations/ai/bulk-review/[batchId] — apply selected results as DRAFT.
 */
import { withAuth } from '@/server/http/with-auth';
import { json, error } from '@/server/http/response';
import { AiBulkReviewApplyBody } from '@/server/http/schemas/translations';
import { applyBatch, getBatch } from '@/server/services/translations/ai/bulk-review-store';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = withAuth<{ batchId: string }>(
  async ({ ctx, params }) => {
    const batchId = params?.batchId;
    if (typeof batchId !== 'string') return error(400, 'invalid_batch_id');
    const batch = await getBatch(ctx.redis, batchId);
    if (!batch) return error(404, 'batch_not_found');
    return json(batch);
  },
  { roles: ['admin', 'developer'] },
);

export const POST = withAuth<{ batchId: string }>(
  async ({ req, ctx, params }) => {
    const batchId = params?.batchId;
    if (typeof batchId !== 'string') return error(400, 'invalid_batch_id');
    const body = (await req.json().catch(() => null)) as unknown;
    const parsed = AiBulkReviewApplyBody.safeParse(body);
    if (!parsed.success) return error(400, 'invalid_body', parsed.error.flatten());
    const out = await applyBatch(ctx, batchId, parsed.data.approvedIds);
    return json(out);
  },
  { roles: ['admin', 'developer'] },
);
