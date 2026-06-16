// GET /api/sync/pull/v2?entityTypes=<t>[,<t>]&cursor[<t>]=<ISO>&limit=<n>
//
// The V2 envelope the SharedWorker `SyncEngineCore` consumes (pullPath =
// '/api/sync/pull/v2'): one page per requested entity type plus a top-level
// `syncRequired` flag. The flag is set when the client's incremental cursor is
// older than the reconcile horizon — the engine then drops its cursors and
// re-pulls from scratch (see `StaleSyncGuard` / `SyncEngineCore.resync`).
//
// Only `beneficiary` has a server pull service today; other registered types
// return an empty page so the engine no-ops gracefully instead of 404ing. The
// legacy `/api/sync/pull` route (single-page shape) is left untouched.
import { type SyncEntityTypeV2, SyncEntityTypeV2Schema } from '@ga10/shared';
import { z } from 'zod';
import { ValidationError } from '@/server/http/errors';
import { json } from '@/server/http/response';
import { assertSyncV2, withAuth } from '@/server/http/with-auth';
import { pullBeneficiariesService } from '@/server/services/sync.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// Beyond this cursor age the incremental stream cannot safely catch the client
// up; we flag `syncRequired` so it drops cursors and re-pulls from scratch. A
// brand-new client (no cursor) is never stale.
const STALE_PULL_HORIZON_MS = 7 * 24 * 60 * 60 * 1000; // 7 days

const limitSchema = z.coerce.number().int().positive().max(500).default(200);

interface PulledRowV2 {
  id: string;
  version: number;
  lastSyncedAt: string;
  data: Record<string, unknown>;
}

interface PullPageV2Out {
  entityType: SyncEntityTypeV2;
  items: PulledRowV2[];
  cursor: string | null;
  hasMore: boolean;
}

export const GET = withAuth(
  async ({ req, ctx, claims }) => {
    // F9 rollout gate — block legacy v1 clients post-cutover (see push route).
    const blocked = assertSyncV2(req);
    if (blocked) return blocked;

    const url = new URL(req.url);
    const entityTypes = (url.searchParams.get('entityTypes') ?? '')
      .split(',')
      .map((t) => t.trim())
      .filter((t): t is SyncEntityTypeV2 => SyncEntityTypeV2Schema.safeParse(t).success);
    if (entityTypes.length === 0) throw new ValidationError('no_valid_entity_types');

    const limitParsed = limitSchema.safeParse(url.searchParams.get('limit') ?? undefined);
    if (!limitParsed.success) throw new ValidationError(limitParsed.error.flatten());
    const limit = limitParsed.data;

    const now = Date.now();
    let syncRequired = false;
    const pages: PullPageV2Out[] = [];

    for (const entityType of entityTypes) {
      const cursorRaw = url.searchParams.get(`cursor[${entityType}]`);
      const since = cursorRaw ? new Date(cursorRaw) : null;
      if (since && Number.isNaN(since.getTime())) {
        throw new ValidationError(`invalid_cursor:${entityType}`);
      }
      // The cursor is too old to reconcile incrementally — mandate a full re-sync.
      if (since && now - since.getTime() > STALE_PULL_HORIZON_MS) {
        syncRequired = true;
      }

      if (entityType === 'beneficiary') {
        const page = await pullBeneficiariesService(ctx, {
          officeIds: claims.officeIds,
          since,
          limit,
        });
        pages.push({
          entityType,
          items: page.items.map((it) => ({
            id: it.id,
            version: it.version,
            lastSyncedAt: (it.lastSyncedAt ?? new Date(0)).toISOString(),
            data: it.data,
          })),
          cursor: page.cursor,
          hasMore: page.hasMore,
        });
      } else {
        // No server pull service yet for this type — an empty page keeps the
        // engine a no-op (it preserves its cursor and moves on).
        pages.push({ entityType, items: [], cursor: cursorRaw, hasMore: false });
      }
    }

    return json({ pages, serverTime: now, syncVersion: 2 as const, syncRequired });
  },
  { csrf: false },
);
