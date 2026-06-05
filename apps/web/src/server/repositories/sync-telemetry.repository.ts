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
