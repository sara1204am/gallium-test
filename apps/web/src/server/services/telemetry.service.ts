// Sync telemetry service.
//
// SYN-007 seeds this with the `opsDeadDueToParent` metric (count of ops dropped
// because their cascade parent was missing, in a trailing window). F7 (TELE-002
// /TELE-003) extends it with ingest + the full /admin/health/sync aggregation;
// this file is the agreed home so the health route can call one service method.
import type { RequestContext } from '../http/context';
import {
  type SyncHealthEventRow,
  countOpsDeadDueToParent,
  findEventsSince,
} from '../repositories/sync-telemetry.repository';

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

// ─── TELE-003 — full /admin/health/sync panel aggregation ────────────────────

export interface EntityCounters {
  applied: number;
  conflict: number;
  dead: number;
  dropped: number;
}

export interface ConnectivityTransition {
  at: string;
  from: string;
  to: string;
}

export interface SyncHealthPanel {
  /** Per-entity-type counters over the window. */
  last24h: Record<string, EntityCounters>;
  /** Top 5 entity types by conflict count. */
  topConflicts: Array<{ entityType: string; count: number }>;
  /** Total `sync_op_dead` events in the window. */
  deadOps: number;
  /** Ops dropped because their cascade parent was missing (SYN-006/007). */
  opsDeadDueToParent: number;
  /** Connectivity online/offline transitions in the window (most recent first). */
  transitions: ConnectivityTransition[];
}

function bumpEntity(
  last24h: Record<string, EntityCounters>,
  entity: string,
): EntityCounters {
  const existing = last24h[entity];
  if (existing) return existing;
  const fresh: EntityCounters = { applied: 0, conflict: 0, dead: 0, dropped: 0 };
  last24h[entity] = fresh;
  return fresh;
}

/** Pure aggregation over raw events — extracted for unit testing. */
export function aggregateSyncHealth(
  events: SyncHealthEventRow[],
  opsDeadDueToParent: number,
): SyncHealthPanel {
  const last24h: Record<string, EntityCounters> = {};
  const topConflictsMap = new Map<string, number>();
  const transitions: ConnectivityTransition[] = [];
  let deadOps = 0;

  for (const e of events) {
    const entity = e.entityType ?? 'unknown';
    switch (e.event) {
      case 'sync_op_applied':
        bumpEntity(last24h, entity).applied += 1;
        break;
      case 'sync_op_conflict': {
        bumpEntity(last24h, entity).conflict += 1;
        topConflictsMap.set(entity, (topConflictsMap.get(entity) ?? 0) + 1);
        break;
      }
      case 'sync_op_dead':
        bumpEntity(last24h, entity).dead += 1;
        deadOps += 1;
        break;
      case 'sync_op_dropped':
        bumpEntity(last24h, entity).dropped += 1;
        break;
      case 'connectivity_transition': {
        const [from = '?', to = '?'] = (e.valueStr ?? '').split('->');
        transitions.push({ at: e.occurredAt.toISOString(), from, to });
        break;
      }
      default:
        break;
    }
  }

  const topConflicts = [...topConflictsMap.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
    .map(([entityType, count]) => ({ entityType, count }));

  return { last24h, topConflicts, deadOps, opsDeadDueToParent, transitions };
}

/**
 * Build the full sync health panel for the admin dashboard (last 24h). Combines
 * the raw event aggregation with the dedicated parent-drop metric (SYN-007).
 */
export async function getSyncHealthPanel(
  ctx: RequestContext,
  windowMs: number = DEFAULT_WINDOW_MS,
): Promise<SyncHealthPanel> {
  const since = new Date(Date.now() - windowMs);
  const [events, opsDeadDueToParent] = await Promise.all([
    findEventsSince(ctx.prisma, since),
    countOpsDeadDueToParent(ctx.prisma, since),
  ]);
  return aggregateSyncHealth(events, opsDeadDueToParent);
}
