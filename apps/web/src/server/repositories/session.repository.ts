// Session repository (AUTH-005).
//
// ONE file per Prisma model (`session`). Encapsulates the aggregate-session
// queries used by `session.service.ts` and the auth-refresh / portal-auth
// services that keep the row in sync with the underlying refresh-token
// family.
//
// The `session` table is the admin-facing "1 row per device/session" view;
// `refresh_token` is the per-rotation store. Both share `familyId` for
// staff sessions (1:N between `session` and `refresh_token` rows). Portal
// sessions are stateless JWTs but still mint a `familyId` so this row
// exists for the admin viewer and for "revoke all my sessions".
import type { Prisma, PrismaClient, session, SessionKind } from '@prisma/client';

export type SessionRow = session;
export type { SessionKind };

type Db = PrismaClient | Prisma.TransactionClient;

export const SESSION_INCLUDE = {
  user: { select: { id: true, email: true, username: true, firstName: true, lastName: true } },
  beneficiary: { select: { id: true, email: true, username: true, firstName: true, lastName: true } },
} satisfies Prisma.sessionInclude;

export type SessionWithRelations = Prisma.sessionGetPayload<{ include: typeof SESSION_INCLUDE }>;

/**
 * List live (not revoked, not expired) sessions, cursor-paginated by id.
 * Returns at most `limit` rows plus one extra so the caller can detect
 * the next page; the service slices the extra off and exposes nextCursor.
 */
export async function listActiveSessions(
  db: PrismaClient,
  opts: {
    kind?: SessionKind;
    userId?: string;
    beneficiaryId?: string;
    cursor?: string;
    limit: number;
  },
): Promise<{ rows: SessionWithRelations[]; nextCursor: string | null }> {
  const rows = await db.session.findMany({
    where: {
      revokedAt: null,
      expiresAt: { gt: new Date() },
      ...(opts.kind ? { kind: opts.kind } : {}),
      ...(opts.userId ? { userId: opts.userId } : {}),
      ...(opts.beneficiaryId ? { beneficiaryId: opts.beneficiaryId } : {}),
    },
    include: SESSION_INCLUDE,
    orderBy: [{ lastSeenAt: 'desc' }, { id: 'desc' }],
    take: opts.limit + 1,
    ...(opts.cursor ? { cursor: { id: opts.cursor }, skip: 1 } : {}),
  });
  const hasMore = rows.length > opts.limit;
  const page = hasMore ? rows.slice(0, opts.limit) : rows;
  return {
    rows: page,
    nextCursor: hasMore ? (page[page.length - 1]?.id ?? null) : null,
  };
}

/** Look up a single session by its familyId (the 1:1 join key). */
export async function findSessionByFamilyId(
  db: Db,
  familyId: string,
): Promise<SessionWithRelations | null> {
  return db.session.findUnique({
    where: { familyId },
    include: SESSION_INCLUDE,
  });
}

/**
 * UPSERT the aggregate row for a family. On create, stamps `createdAt`
 * and `lastSeenAt` to now; on every subsequent rotation we bump
 * `lastSeenAt` and refresh the agent/IP if they changed. Revoked rows
 * are not auto-revived (a stolen token would be caught at rotation
 * time by `auth-refresh.service`, not by re-recording here).
 */
export async function upsertSession(
  db: Db,
  data: {
    familyId: string;
    userId?: string | null;
    beneficiaryId?: string | null;
    kind: SessionKind;
    userAgent?: string | null;
    ipHash?: string | null;
    expiresAt: Date;
  },
): Promise<SessionRow> {
  const now = new Date();
  return db.session.upsert({
    where: { familyId: data.familyId },
    create: {
      familyId: data.familyId,
      userId: data.userId ?? null,
      beneficiaryId: data.beneficiaryId ?? null,
      kind: data.kind,
      userAgent: data.userAgent ?? null,
      ipHash: data.ipHash ?? null,
      createdAt: now,
      lastSeenAt: now,
      expiresAt: data.expiresAt,
    },
    update: {
      lastSeenAt: now,
      expiresAt: data.expiresAt,
      ...(data.userAgent !== undefined ? { userAgent: data.userAgent } : {}),
      ...(data.ipHash !== undefined ? { ipHash: data.ipHash } : {}),
      ...(data.userId !== undefined ? { userId: data.userId } : {}),
      ...(data.beneficiaryId !== undefined ? { beneficiaryId: data.beneficiaryId } : {}),
    },
  });
}

/**
 * Mark a single session revoked. Idempotent — already-revoked rows stay
 * stamped with their original reason. The caller is responsible for
 * cascading into the `refresh_token` family (staff) when relevant.
 */
export async function revokeSessionByFamilyId(
  db: Db,
  familyId: string,
  reason: string,
  now: Date = new Date(),
): Promise<{ count: number }> {
  const { count } = await db.session.updateMany({
    where: { familyId, revokedAt: null },
    data: { revokedAt: now, revokedReason: reason },
  });
  return { count };
}

/**
 * Revoke every active session for a user (logout-all / force-logout).
 * Filters by `kind` so a STAFF revoke never touches portal sessions and
 * vice versa. Idempotent on already-revoked rows.
 */
export async function revokeAllSessionsForUser(
  db: Db,
  userId: string,
  kind: SessionKind,
  reason: string,
  now: Date = new Date(),
): Promise<{ count: number }> {
  const { count } = await db.session.updateMany({
    where: { userId, kind, revokedAt: null },
    data: { revokedAt: now, revokedReason: reason },
  });
  return { count };
}

/**
 * Revoke every active session for a beneficiary (portal logout-all).
 */
export async function revokeAllSessionsForBeneficiary(
  db: Db,
  beneficiaryId: string,
  kind: SessionKind,
  reason: string,
  now: Date = new Date(),
): Promise<{ count: number }> {
  const { count } = await db.session.updateMany({
    where: { beneficiaryId, kind, revokedAt: null },
    data: { revokedAt: now, revokedReason: reason },
  });
  return { count };
}
