/**
 * GET  /api/translations/ai/batches/[id]?kind=bulk-review
 *      — read pending bulk-review results staged in Redis.
 * POST /api/translations/ai/batches/[id]?kind=bulk-review
 *      — apply selected results as DRAFT.
 *
 * Replaces the old `bulk-review/[batchId]` route. `kind` is a required query
 * param; only `bulk-review` is supported for now (validated up front so future
 * batch kinds can slot in without a new route file).
 */
import { withAuth } from '@/server/http/with-auth';
import { json, error } from '@/server/http/response';
import { AiBulkReviewApplyBody } from '@/server/http/schemas/translations';
import { applyBatch, getBatch } from '@/server/services/translations/ai/bulk-review-store';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const SUPPORTED_KINDS = new Set(['bulk-review']);

function assertKind(req: Request): string | null {
  const kind = new URL(req.url).searchParams.get('kind') ?? 'bulk-review';
  return SUPPORTED_KINDS.has(kind) ? null : kind;
}

export const GET = withAuth<{ id: string }>(
  async ({ req, ctx, params }) => {
    const badKind = assertKind(req);
    if (badKind !== null) return error(400, 'unsupported_kind', { kind: badKind });
    const batchId = params?.id;
    if (typeof batchId !== 'string') return error(400, 'invalid_batch_id');
    const batch = await getBatch(ctx.redis, batchId);
    if (!batch) return error(404, 'batch_not_found');
    return json(batch);
  },
  { roles: ['admin', 'developer'] },
);

export const POST = withAuth<{ id: string }>(
  async ({ req, ctx, params }) => {
    const badKind = assertKind(req);
    if (badKind !== null) return error(400, 'unsupported_kind', { kind: badKind });
    const batchId = params?.id;
    if (typeof batchId !== 'string') return error(400, 'invalid_batch_id');
    const body = (await req.json().catch(() => null)) as unknown;
    const parsed = AiBulkReviewApplyBody.safeParse(body);
    if (!parsed.success) return error(400, 'invalid_body', parsed.error.flatten());
    const out = await applyBatch(ctx, batchId, parsed.data.approvedIds);
    return json(out);
  },
  { roles: ['admin', 'developer'] },
);
