// SYN-007 — sync telemetry repository.
//
// Thin Prisma access over `sync_telemetry_event` for the server-emitted sync
// metrics. Today it records and counts the `op_dead_due_to_parent` event used
// by the /admin/health/sync panel (`opsDeadDueToParent`). Client-batched
// telemetry ingest (TELE-002) writes to the same table via its own path.
import type { Prisma, PrismaClient } from '@prisma/client';

/** Canonical event name for an op dropped because its parent was missing. */
export const EVENT_OP_DEAD_DUE_TO_PARENT = 'op_dead_due_to_parent';

export interface ParentDropEventInput {
  userId?: string | null;
  deviceId?: string | null;
  entityType: string;
  /** The orphaned child's entityId (stored in valueStr for traceability). */
  entityId: string;
}

/**
 * Append one `op_dead_due_to_parent` telemetry event. Accepts a transaction
 * client so it can be written atomically with the op-log drop.
 */
export async function recordOpDeadDueToParent(
  tx: Prisma.TransactionClient | PrismaClient,
  input: ParentDropEventInput,
): Promise<void> {
  await tx.sync_telemetry_event.create({
    data: {
      userId: input.userId ?? null,
      deviceId: input.deviceId ?? null,
      event: EVENT_OP_DEAD_DUE_TO_PARENT,
      entityType: input.entityType,
      valueStr: input.entityId.slice(0, 200),
    },
  });
}

/**
 * Count `op_dead_due_to_parent` events newer than `since`. Powers the
 * `opsDeadDueToParent` metric on the sync health panel.
 */
export async function countOpsDeadDueToParent(
  prisma: PrismaClient,
  since: Date,
): Promise<number> {
  return prisma.sync_telemetry_event.count({
    where: {
      event: EVENT_OP_DEAD_DUE_TO_PARENT,
      occurredAt: { gt: since },
    },
  });
}

// TELE-003 — health-panel aggregation source.

export interface SyncHealthEventRow {
  event: string;
  entityType: string | null;
  valueStr: string | null;
  occurredAt: Date;
}

/**
 * Fetch the lean event projection used by the /admin/health/sync aggregation
 * (last 24h by default). Capped to avoid unbounded reads on a busy instance.
 */
export async function findEventsSince(
  prisma: PrismaClient,
  since: Date,
  take = 50_000,
): Promise<SyncHealthEventRow[]> {
  return prisma.sync_telemetry_event.findMany({
    where: { occurredAt: { gte: since } },
    select: { event: true, entityType: true, valueStr: true, occurredAt: true },
    orderBy: { occurredAt: 'desc' },
    take,
  });
}

// TELE-002 — client telemetry ingest.

export interface TelemetryIngestRow {
  event: string;
  entityType?: string;
  latencyMs?: number;
  valueStr?: string;
  occurredAt: Date;
}

export interface TelemetryIngestContext {
  userId?: string | null;
  deviceId?: string | null;
  appVersion?: string | null;
}

/**
 * Bulk-insert a batch of client telemetry events. The (userId/deviceId/
 * appVersion) context is stamped onto every row. Uses createMany for one
 * round-trip.
 */
export async function insertTelemetryEvents(
  prisma: PrismaClient,
  ctx: TelemetryIngestContext,
  rows: TelemetryIngestRow[],
): Promise<number> {
  if (rows.length === 0) return 0;
  const result = await prisma.sync_telemetry_event.createMany({
    data: rows.map((r) => ({
      userId: ctx.userId ?? null,
      deviceId: ctx.deviceId ?? null,
      appVersion: ctx.appVersion ?? null,
      event: r.event.slice(0, 50),
      entityType: r.entityType?.slice(0, 50) ?? null,
      latencyMs: r.latencyMs ?? null,
      valueStr: r.valueStr?.slice(0, 200) ?? null,
      occurredAt: r.occurredAt,
    })),
  });
  return result.count;
}
