// Sync telemetry service.
//
// SYN-007 seeds this with the `opsDeadDueToParent` metric (count of ops dropped
// because their cascade parent was missing, in a trailing window). F7 (TELE-002
// /TELE-003) extends it with ingest + the full /admin/health/sync aggregation;
// this file is the agreed home so the health route can call one service method.
import type { RequestContext } from '../http/context';
import { countOpsDeadDueToParent } from '../repositories/sync-telemetry.repository';

const DEFAULT_WINDOW_MS = 24 * 60 * 60 * 1000; // 24h

export interface SyncHealthMetrics {
  /** Ops dropped with reason `parent_not_found` in the window (SYN-006/007). */
  opsDeadDueToParent: number;
}

/**
 * Aggregate the sync health metrics for the admin panel. `windowMs` defaults to
 * the last 24h (the panel's headline window).
 */
export async function getSyncHealthMetrics(
  ctx: RequestContext,
  windowMs: number = DEFAULT_WINDOW_MS,
): Promise<SyncHealthMetrics> {
  const since = new Date(Date.now() - windowMs);
  const opsDeadDueToParent = await countOpsDeadDueToParent(ctx.prisma, since);
  return { opsDeadDueToParent };
}
