// POST /api/sync/push — accept a batch of client ops, apply each in its own
// transaction. Idempotent: an opId submitted twice returns the original
// outcome. Authentication required; the JWT.sub is pinned as the authorId,
// any client-supplied authorId mismatch is rejected by the service.
//
// CSRF (Sync v2, REQ-AUTH-4): the double-submit header is SKIPPED here. The
// SharedWorker engine posts ops without a readable CSRF cookie; the sole CSRF
// control for /api/sync/* is SameSite=Lax on the auth cookies (the browser
// will not attach them to a cross-site fetch/XHR or form POST). Idempotency +
// rate-limiting are defence-in-depth only. If the cookies ever move to
// SameSite=None, double-submit MUST be re-enabled here (15-RUNBOOK §4).
import { ValidationError } from '@/server/http/errors';
import { json } from '@/server/http/response';
import { assertSyncV2, withAuth } from '@/server/http/with-auth';
import { pushSchema } from '@/server/http/schemas/sync';
import { applyOp, type SyncOp } from '@/server/services/sync.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const POST = withAuth(async ({ req, ctx, claims }) => {
  // F9 rollout gate — after the cutover instant, a legacy v1 client (no
  // `X-Sync-Version: 2` header) is rejected with 503 `sync_v1_deprecated`
  // so the client SW triggers the blocking force-update modal. Before the
  // cutoff, or with the kill switch on, this is a no-op (returns null).
  const blocked = assertSyncV2(req);
  if (blocked) return blocked;

  const raw = await req.json().catch(() => {
    throw new ValidationError('invalid_json');
  });
  const input = pushSchema.parse(raw);

  const outcomes = [];
  for (const opIn of input.ops) {
    const op: SyncOp = {
      ...opIn,
      authorId: claims.sub, // pinned from JWT (defence in depth)
    };
    try {
      const outcome = await applyOp(ctx, { authorId: claims.sub, roles: claims.roles, officeIds: claims.officeIds }, op);
      outcomes.push(outcome);
    } catch (e) {
      ctx.logger.warn({ err: e, opId: opIn.opId }, 'sync.push: op failed');
      outcomes.push({
        opId: opIn.opId,
        result: 'error',
        message: e instanceof Error ? e.message : 'unknown',
        entityId: opIn.entityId,
      });
    }
  }
  return json({ outcomes });
}, { csrf: false });
