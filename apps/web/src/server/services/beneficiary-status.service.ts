// CRIT-2 — single chokepoint for portal beneficiary status transitions.
//
// Every code path that flips a beneficiary between `active` / `suspended` /
// `pending_verification` / `inactive` (or applies a soft-delete) MUST go
// through this service. The two non-negotiable invariants it enforces:
//
//   1. `sessionVersion` is incremented — this is the security-critical bit.
//      `withPortalAuth.assertBeneficiaryActive` compares every incoming
//      portal v2 JWT's `sessionVersion` claim against the row; bumping the
//      row invalidates every active token, forcing the user to re-login.
//
//   2. `lastStatusChangeAt` + `lastStatusChangeReason` are stamped in the
//      same `UPDATE` so the audit trail cannot drift from the watermark
//      (no race window where one is set and the other isn't).
//
// Pass `opts.softDelete: true` to also flip `softDelete` + stamp
// `softDeletedAt` atomically — e.g. for GDPR / staff "trash" actions.
//
// `actorId` is optional and only used for a best-effort audit-queue enqueue
// (mirrors account-lockout.service.ts); a failure to enqueue never blocks
// the status change.
import type { Prisma, PrismaClient } from '@prisma/client';
import { NotFoundError } from '../http/errors';
import { logger } from '../logger';
import { entityAuditQueue } from '../queues/entity-audit.queue';

/**
 * Lifecycle states a portal beneficiary can hold. `withPortalAuth` only
 * admits `active` into the portal; the others are kept for the admin UI,
 * signup, and the suspended-after-failed-login path.
 */
export type BeneficiaryStatus =
  | 'active'
  | 'suspended'
  | 'pending_verification'
  | 'inactive';

export interface SetBeneficiaryStatusOptions {
  /** Free-text reason, capped to 500 chars at the column level. Required. */
  reason: string;
  /** When true, also flip softDelete + stamp softDeletedAt. */
  softDelete?: boolean;
  /** Staff user id performing the change; best-effort audit only. */
  actorId?: string;
}

const RESULT_SELECT = {
  id: true,
  status: true,
  softDelete: true,
  softDeletedAt: true,
  sessionVersion: true,
  lastStatusChangeAt: true,
  lastStatusChangeReason: true,
  updatedAt: true,
} as const;

export type BeneficiaryStatusRow = Prisma.beneficiaryGetPayload<{
  select: typeof RESULT_SELECT;
}>;

export async function setBeneficiaryStatus(
  prisma: PrismaClient,
  beneficiaryId: string,
  nextStatus: BeneficiaryStatus,
  opts: SetBeneficiaryStatusOptions,
): Promise<BeneficiaryStatusRow> {
  if (!opts.reason || opts.reason.trim().length === 0) {
    throw new Error('setBeneficiaryStatus: reason is required');
  }
  const now = new Date();
  try {
    const row = await prisma.beneficiary.update({
      where: { id: beneficiaryId },
      data: {
        status: nextStatus,
        // CRIT-2: kills every active portal v2 JWT.
        sessionVersion: { increment: 1 },
        lastStatusChangeAt: now,
        lastStatusChangeReason: opts.reason,
        ...(opts.softDelete
          ? { softDelete: true, softDeletedAt: now }
          : {}),
        updatedAt: Date.now(),
      },
      select: RESULT_SELECT,
    });
    enqueueStatusAudit(row.id, nextStatus, opts).catch((err) => {
      logger.warn(
        { err, beneficiaryId: row.id, actorId: opts.actorId },
        'setBeneficiaryStatus: audit enqueue failed',
      );
    });
    return row;
  } catch (err) {
    // Prisma P2025 = "An operation failed because it depends on one or more
    // records that were required but not found." Convert to a typed 404 so
    // the route layer can map it without leaking driver internals.
    if ((err as { code?: string } | null)?.code === 'P2025') {
      throw new NotFoundError('beneficiary_not_found');
    }
    throw err;
  }
}

async function enqueueStatusAudit(
  beneficiaryId: string,
  nextStatus: BeneficiaryStatus,
  opts: SetBeneficiaryStatusOptions,
): Promise<void> {
  await entityAuditQueue.add('audit', {
    model: 'beneficiary',
    entityId: beneficiaryId,
    operation: 'update',
    userId: opts.actorId ?? null,
    diffJson: {
      event: 'beneficiary_status_change',
      status: nextStatus,
      reason: opts.reason,
      softDelete: opts.softDelete === true,
    },
  });
}
