// CONFL-001 — sync conflict resolution service.
//
// Extracted from sync.service.ts (which kept the original minimal resolver) and
// hardened with:
//   - ownership check (a conflict can only be resolved by its author),
//   - idempotency (re-resolving a closed conflict returns alreadyResolved:true),
//   - an entity_audit_log row written atomically with the resolution so every
//     resolution is auditable (operation='sync.conflict.resolve').
//
// The follow-up op (writing the user's merged/accepted value back) is enqueued
// by the client via /api/sync/push, mirroring the existing flow — the route
// returns pushFollowup so the client knows when to do so.
import type { Prisma } from '@prisma/client';
import type { RequestContext } from '../http/context';
import { ForbiddenError, NotFoundError } from '../http/errors';
import { findConflictById } from '../repositories/sync.repository';

export type ConflictResolution = 'dropped' | 'kept_current' | 'accepted_proposed' | 'merged';

/** entity_audit_log.operation value for a resolved sync conflict (≤30 chars). */
export const AUDIT_OP_CONFLICT_RESOLVE = 'sync.conflict.resolve';

export interface ResolveConflictResult {
  conflict: {
    id: string;
    opId: string;
    entityType: string;
    entityId: string;
    field: string;
    resolvedAt: Date | null;
    resolution: string | null;
  };
  alreadyResolved: boolean;
}

/**
 * Resolve a conflict row owned by `callerId`. Throws NotFoundError when the
 * conflict does not exist and ForbiddenError when it belongs to another user.
 * Idempotent: a conflict that is already resolved returns the current state
 * with `alreadyResolved: true` and writes no second audit row.
 */
export async function resolveConflictService(
  ctx: RequestContext,
  conflictId: string,
  callerId: string,
  resolution: ConflictResolution,
): Promise<ResolveConflictResult> {
  const conflict = await findConflictById(ctx.prisma, conflictId);
  if (!conflict) throw new NotFoundError('conflict_not_found');
  if (conflict.authorId !== callerId) throw new ForbiddenError('conflict_not_owned');

  if (conflict.resolvedAt) {
    return {
      conflict: {
        id: conflict.id,
        opId: conflict.opId,
        entityType: conflict.entityType,
        entityId: conflict.entityId,
        field: conflict.field,
        resolvedAt: conflict.resolvedAt,
        resolution: conflict.resolution,
      },
      alreadyResolved: true,
    };
  }

  const resolvedAt = new Date();
  await ctx.prisma.$transaction(async (tx) => {
    await tx.sync_conflict.update({
      where: { id: conflictId },
      data: { resolvedAt, resolution },
    });
    await tx.entity_audit_log.create({
      data: {
        model: conflict.entityType.slice(0, 80),
        entityId: conflict.entityId,
        operation: AUDIT_OP_CONFLICT_RESOLVE,
        userId: callerId,
        diffJson: {
          conflictId,
          opId: conflict.opId,
          field: conflict.field,
          resolution,
        } as Prisma.InputJsonValue,
      },
    });
  });

  return {
    conflict: {
      id: conflict.id,
      opId: conflict.opId,
      entityType: conflict.entityType,
      entityId: conflict.entityId,
      field: conflict.field,
      resolvedAt,
      resolution,
    },
    alreadyResolved: false,
  };
}
