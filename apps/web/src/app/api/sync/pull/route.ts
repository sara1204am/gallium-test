// GET /api/sync/pull?entityType=beneficiary&since=<ISO>&limit=<n>
//
// Returns rows whose server-side `lastSyncedAt` is newer than `since`. The
// client persists the response cursor and feeds it back on the next pull
// so the stream is incremental. Office scope from the JWT — admins with
// officeIds=['*'] see everything.
import { ValidationError } from '@/server/http/errors';
import { json } from '@/server/http/response';
import { assertSyncV2, withAuth } from '@/server/http/with-auth';
import { pullQuerySchema } from '@/server/http/schemas/sync';
import { pullBeneficiariesService } from '@/server/services/sync.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// Beyond this age, a client's incremental pull cursor is considered too old to
// reconcile safely — we flag `syncRequired` so the client drops its cursors and
// re-pulls from scratch (see StaleSyncGuard / SyncEngineCore.resync). A
// brand-new client (no `since`) is never stale.
const STALE_PULL_HORIZON_MS = 7 * 24 * 60 * 60 * 1000; // 7 days

export const GET = withAuth(async ({ req, ctx, claims }) => {
  // F9 rollout gate — block legacy v1 clients post-cutover (see push route).
  const blocked = assertSyncV2(req);
  if (blocked) return blocked;

  const url = new URL(req.url);
  const parsed = pullQuerySchema.safeParse({
    entityType: url.searchParams.get('entityType'),
    since: url.searchParams.get('since') ?? undefined,
    limit: url.searchParams.get('limit') ?? undefined,
  });
  if (!parsed.success) throw new ValidationError(parsed.error.flatten());

  const since = parsed.data.since ? new Date(parsed.data.since) : null;
  // The client's cursor is too old to reconcile incrementally — tell it to drop
  // its cursors and re-pull from scratch instead of streaming stale deltas.
  const syncRequired = since != null && Date.now() - since.getTime() > STALE_PULL_HORIZON_MS;
  if (parsed.data.entityType === 'beneficiary') {
    const page = await pullBeneficiariesService(ctx, {
      officeIds: claims.officeIds,
      since,
      limit: parsed.data.limit,
    });
    return json({ ...page, syncRequired });
  }
  // Unreachable — pullQuerySchema enums the entity type — kept as a tripwire.
  throw new ValidationError('unsupported_entity_type');
}, { csrf: false });
