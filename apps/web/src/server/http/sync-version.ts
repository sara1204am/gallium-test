// Sync v2 rollout gate (F9 ROLLOUT-001 / ROLLOUT-004).
//
// Hard-cut force-update mechanism for the Sync v2 release. After the cutover
// instant (`SYNC_VERSION_CUTOFF`), every legacy v1 client that hits a sync
// route without `X-Sync-Version: 2` is rejected with 503 `sync_v1_deprecated`,
// which the client SW turns into the blocking <UpdateRequiredModal />.
//
// The env is read per call (NOT cached at module load) so the kill switch
// (`SYNC_VERSION_CUTOFF=never`) and an emergency cutoff change take effect on
// the next request after a `pm2 reload`, without a code deploy (15-RUNBOOK §3.1).
//
// Lives in its own tiny module (importing only `env`) so it can be unit-tested
// without pulling in the full auth/logger/prisma chain of `with-auth.ts`, which
// re-exports `assertSyncV2` for ergonomic use at route-handler call sites.
import { NextResponse, type NextRequest } from 'next/server';
import { env } from '../env';

/** Resolve the v2 cutoff instant in ms, or `null` when enforcement is OFF. */
export function resolveSyncCutoffMs(): number | null {
  const raw = (env.SYNC_VERSION_CUTOFF ?? 'never').trim();
  // 'never' (and any non-date) = kill switch ON → never enforce. Treating an
  // unparseable value as "off" is the safe default: a typo can't lock out v1.
  if (raw === '' || raw.toLowerCase() === 'never') return null;
  const ms = new Date(raw).getTime();
  return Number.isFinite(ms) ? ms : null;
}

/**
 * Gate a sync route on the X-Sync-Version header once the cutover is in effect.
 * Call at the top of /api/sync/* handlers, before doing any work:
 *
 *   const blocked = assertSyncV2(req);
 *   if (blocked) return blocked;
 *
 * @returns a 503 response to return immediately, or `null` to proceed.
 */
export function assertSyncV2(req: NextRequest): NextResponse | null {
  const cutoffMs = resolveSyncCutoffMs();
  // Kill switch on, or cutoff still in the future → accept v1 and v2 alike.
  if (cutoffMs === null || Date.now() < cutoffMs) return null;
  const version = req.headers.get('x-sync-version') ?? '1';
  if (version === '2') return null; // v2 client → normal flow.
  return NextResponse.json(
    { error: { code: 'sync_v1_deprecated' } },
    { status: 503, headers: { 'Retry-After': '60' } },
  );
}
