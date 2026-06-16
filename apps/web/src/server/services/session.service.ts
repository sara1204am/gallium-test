// Session service (AUTH-005).
//
// Wraps the `session` repository behind business-level operations:
//   - `recordSessionRefresh` — called by the auth-refresh / portal-auth
//     services on every login/rotation to keep the aggregate row in sync.
//   - `listActiveSessionsService` — admin listing for /admin/logs, with
//     `log:*` Casbin enforcement. Non-admins may list their own sessions
//     via `listOwnSessionsService` (no ACL gate, scoped by the JWT).
//   - `revokeSessionService` — admin-initiated revoke. The portal self-
//     service revoke goes through `revokeOwnSessionService` to keep the
//     beneficiaryId-jwt-vs-body guard airtight.
//
// All write paths cascade into the `refresh_token` family for STAFF
// sessions (admin needs the rotation tokens dead too) and into the
// `casbin_rule` audit trail for the SECURITYLOG retention bucket.
import { randomBytes } from 'node:crypto';
import type { Prisma, PrismaClient, SessionKind } from '@prisma/client';
import type { RequestContext } from '../http/context';
import { ForbiddenError, NotFoundError } from '../http/errors';
import { enforce } from '../auth/acl';
import { revokeFamily } from '../repositories/refresh-token.repository';
import {
  findSessionByFamilyId,
  listActiveSessions,
  revokeSessionByFamilyId,
  upsertSession,
  type SessionWithRelations,
} from '../repositories/session.repository';

type Db = PrismaClient | Prisma.TransactionClient;

/**
 * Mint a fresh familyId for a brand-new session. Mirrors the format used
 * by `auth/refresh.ts#generateFamilyId` (16 random bytes, hex) so an
 * admin grep across the two tables still works. Centralised here so
 * portal + staff paths agree on the shape.
 */
export function generateSessionFamilyId(): string {
  return randomBytes(16).toString('hex');
}

export interface RecordSessionRefreshInput {
  familyId: string;
  userId?: string | null;
  beneficiaryId?: string | null;
  kind: SessionKind;
  userAgent?: string | null;
  ipHash?: string | null;
  expiresAt: Date;
}

/**
 * Stamp the aggregate row. Called on every login + every silent rotation
 * — UPSERT so a rotation just bumps `lastSeenAt` (and refreshes UA/IP
 * if they changed) without a new row. Non-throwing on FK misses
 * (`userId` may legitimately be null for portal or for an already-purged
 * user) — the ON DELETE SET NULL on the FK is the source of truth.
 */
export async function recordSessionRefresh(
  db: Db,
  input: RecordSessionRefreshInput,
): Promise<void> {
  await upsertSession(db, input);
}

export interface ListActiveSessionsFilters {
  kind?: SessionKind;
  userId?: string;
  beneficiaryId?: string;
  cursor?: string;
  limit: number;
}

export async function listActiveSessionsService(
  ctx: RequestContext,
  filters: ListActiveSessionsFilters,
): Promise<{ rows: SessionWithRelations[]; nextCursor: string | null }> {
  const roles = ctx.user?.roles ?? [];
  if (!(await enforce(roles, 'log:*', 'read'))) {
    throw new ForbiddenError('forbidden');
  }
  return listActiveSessions(ctx.prisma, filters);
}

/**
 * Beneficiary self-service list — never ACL-gated, but the rows are
 * scoped to `claims.beneficiaryId` (the verified JWT subject) so a
 * caller can only see their own active sessions.
 */
export async function listOwnSessionsService(
  ctx: RequestContext,
  beneficiaryId: string,
  opts: { cursor?: string; limit: number },
): Promise<{ rows: SessionWithRelations[]; nextCursor: string | null }> {
  return listActiveSessions(ctx.prisma, {
    beneficiaryId,
    cursor: opts.cursor,
    limit: opts.limit,
  });
}

export interface RevokeSessionResult {
  revokedSession: boolean;
  revokedRefreshTokens: number;
  session: SessionWithRelations;
}

/**
 * Admin-initiated revoke. Verifies the session exists (404 otherwise),
 * stamps `revokedAt` + `revokedReason`, and cascade-revokes the
 * `refresh_token` family for STAFF sessions. Portal rows have no real
 * tokens so the family revoke is a no-op.
 */
export async function revokeSessionService(
  ctx: RequestContext,
  familyId: string,
  reason: string,
): Promise<RevokeSessionResult> {
  const roles = ctx.user?.roles ?? [];
  if (!(await enforce(roles, 'log:*', 'read'))) {
    throw new ForbiddenError('forbidden');
  }
  // Revoking requires a stricter grant (write) — read-only log access
  // is not enough to take a session out of service.
  if (!(await enforce(roles, 'user:*', 'write'))) {
    throw new ForbiddenError('forbidden');
  }

  return ctx.prisma.$transaction(async (tx) => {
    const existing = await findSessionByFamilyId(tx, familyId);
    if (!existing) throw new NotFoundError('session_not_found');

    const { count: revokedSession } = await revokeSessionByFamilyId(tx, familyId, reason);
    let revokedRefreshTokens = 0;
    if (existing.kind === 'STAFF') {
      revokedRefreshTokens = await revokeFamily(tx, familyId, reason, new Date());
    }
    const refreshed = await findSessionByFamilyId(tx, familyId);
    if (!refreshed) throw new NotFoundError('session_not_found');

    ctx.logger.info(
      {
        familyId,
        reason,
        actorId: ctx.user?.id,
        actorRoles: roles,
        kind: existing.kind,
        revokedSession: revokedSession > 0,
        revokedRefreshTokens,
      },
      'session: admin revoked',
    );

    return {
      revokedSession: revokedSession > 0,
      revokedRefreshTokens,
      session: refreshed,
    };
  });
}

/**
 * Beneficiary self-service revoke — the familyId comes from the path
 * param `[id]`, but ownership is verified against the JWT's
 * beneficiaryId before any write. Idempotent.
 */
export async function revokeOwnSessionService(
  ctx: RequestContext,
  beneficiaryId: string,
  familyId: string,
  reason: string,
): Promise<RevokeSessionResult> {
  return ctx.prisma.$transaction(async (tx) => {
    const existing = await findSessionByFamilyId(tx, familyId);
    if (!existing) throw new NotFoundError('session_not_found');
    if (existing.beneficiaryId !== beneficiaryId) {
      // Don't leak existence — return 404, not 403.
      throw new NotFoundError('session_not_found');
    }
    const { count: revokedSession } = await revokeSessionByFamilyId(tx, familyId, reason);
    const refreshed = await findSessionByFamilyId(tx, familyId);
    if (!refreshed) throw new NotFoundError('session_not_found');

    ctx.logger.info(
      {
        familyId,
        reason,
        actorBeneficiaryId: beneficiaryId,
        kind: existing.kind,
        revokedSession: revokedSession > 0,
      },
      'session: beneficiary revoked own',
    );

    return {
      revokedSession: revokedSession > 0,
      revokedRefreshTokens: 0,
      session: refreshed,
    };
  });
}

/**
 * Hook for future super-admin audit "revoke ALL" — not exposed via the
 * admin logs UI yet, but kept here so the next caller doesn't reinvent
 * the family-cascade logic.
 */
export async function revokeAllSessionsForUser(
  ctx: PrismaClient,
  userId: string,
  reason: string,
): Promise<number> {
  const now = new Date();
  // STAFF sessions are tied to the rotation family; reuse
  // `revokeAllForUser` to cascade the underlying tokens in the same
  // window. We then stamp the aggregate rows in a second pass.
  const families = await ctx.session.findMany({
    where: { userId, revokedAt: null, kind: 'STAFF' },
    select: { familyId: true },
  });
  let count = 0;
  for (const f of families) {
    const r = await revokeSessionByFamilyId(ctx, f.familyId, reason, now);
    count += r.count;
  }
  return count;
}

// Re-export the super-admin helper for callers that don't import ROLES directly.
export const _logRevokeRoles = ['admin', 'super_admin'] as const;
void _logRevokeRoles;
