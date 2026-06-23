// Refresh-token service (Sync v2 / F4, AUTH-002).
//
// Opaque, DB-backed refresh tokens with rotation + family (reuse) revocation.
// This replaces the stateless JWT refresh flow (`auth.service.refresh`) for the
// new `/api/auth/refresh` endpoint: on every use the presented token is
// revoked (`revokedReason='rotated'`) and a fresh token is issued in the same
// `familyId`. Re-using an already-revoked token is treated as theft — the
// whole family is revoked (`revokedReason='compromised'`) and a
// `CompromiseDetectedError` is thrown.
//
// Concurrency: the rotate path runs the find→revoke→create sequence inside a
// single transaction and gates the new token on an optimistic
// `revokeIfActive` (UPDATE ... WHERE revoked_at IS NULL) count. If two requests
// race with the same token, only one observes count===1 and issues a new
// token; the other observes count===0, treats it as reuse, and revokes the
// family.
import type { Prisma, PrismaClient } from '@prisma/client';
import {
  createRefreshToken,
  findByTokenHash,
  revokeAllForUser as revokeAllForUserRepo,
  revokeFamily,
  revokeIfActive,
  revokeIfActiveWithReplacement,
} from '../repositories/refresh-token.repository';
import { revokeSessionByFamilyId, revokeAllSessionsForUser } from '../repositories/session.repository';
import {
  generateFamilyId,
  generateOpaqueToken,
  hashIp,
  hashToken,
} from '../auth/refresh';
import { recordSessionRefresh } from './session.service';
import { env } from '../env';
import { logger } from '../logger';

const REFRESH_TTL_MS = env.REFRESH_TOKEN_TTL_DAYS * 86_400_000;
// Window during which re-presenting a just-rotated token is a benign concurrent
// duplicate (mint a sibling) rather than stolen-token replay (revoke family).
const ROTATION_GRACE_MS = env.REFRESH_ROTATION_GRACE_SEC * 1000;
// Hard cap for the chain-aware benign check below. A live rotation chain head
// only proves the session is alive, NOT that the presented token wasn't stolen,
// so the chain check must NOT extend the benign window for the whole session —
// that would let a stolen, already-rotated token mint siblings undetected for as
// long as the legitimate client keeps rotating. Bound it to a few minutes so a
// genuine slow-network/long-backoff retry still passes while a later replay is
// caught as reuse. Derived from the grace so it scales with config.
const ROTATION_CHAIN_MAX_MS = ROTATION_GRACE_MS * 10;

export interface RefreshTokenInput {
  userId: string;
  userAgent: string;
  ip: string;
  /** Reuse an existing family (rotation). Omit to start a new family (login). */
  familyId?: string;
}

export interface RefreshTokenOutput {
  token: string; // opaque; sent to the client (cookie value)
  familyId: string; // for cascade revocation
  expiresAt: Date;
}

export interface RotateResult extends RefreshTokenOutput {
  userId: string;
}

export class CompromiseDetectedError extends Error {
  constructor(msg = 'refresh_compromised') {
    super(msg);
    this.name = 'CompromiseDetectedError';
  }
}

type Db = PrismaClient | Prisma.TransactionClient;

interface IssueCtx {
  userId: string;
  userAgent: string;
  ip: string;
  familyId: string;
  /**
   * Pre-generated opaque token. The winner rotation path generates the token
   * FIRST so it can stamp `replacedByHash` on the old row before persisting the
   * new row — both must use the SAME token. Omit (login / sibling mints) to let
   * `issue` generate a fresh one.
   */
  token?: string;
}

async function issue(db: Db, ctx: IssueCtx): Promise<RefreshTokenOutput> {
  const token = ctx.token ?? generateOpaqueToken();
  const expiresAt = new Date(Date.now() + REFRESH_TTL_MS);
  await createRefreshToken(db, {
    userId: ctx.userId,
    familyId: ctx.familyId,
    tokenHash: hashToken(token),
    userAgent: ctx.userAgent.slice(0, 500) || null,
    ipHash: ctx.ip ? hashIp(ctx.ip) : null,
    expiresAt,
  });
  // AUTH-005: keep the aggregate `session` row in sync with the rotation
  // family. On a brand-new family this inserts; on a rotation it bumps
  // `lastSeenAt` and refreshes UA/IP if the caller changed networks.
  await recordSessionRefresh(db, {
    familyId: ctx.familyId,
    userId: ctx.userId,
    kind: 'STAFF',
    userAgent: ctx.userAgent.slice(0, 500) || null,
    ipHash: ctx.ip ? hashIp(ctx.ip) : null,
    expiresAt,
  });
  return { token, familyId: ctx.familyId, expiresAt };
}

/**
 * Mint a brand-new refresh token in a fresh family. Called at login/signup.
 */
export async function generateRefreshToken(
  prisma: PrismaClient,
  input: RefreshTokenInput,
): Promise<RefreshTokenOutput> {
  return issue(prisma, {
    userId: input.userId,
    userAgent: input.userAgent,
    ip: input.ip,
    familyId: input.familyId ?? generateFamilyId(),
  });
}

/**
 * Rotate a refresh token. Revokes the presented token and issues a new one in
 * the same family. Throws `CompromiseDetectedError` (and cascade-revokes the
 * family) if the presented token is missing, expired, or already revoked.
 */
export async function rotateRefreshToken(
  prisma: PrismaClient,
  oldToken: string,
  ctx: { userAgent: string; ip: string },
): Promise<RotateResult> {
  const oldHash = hashToken(oldToken);

  return prisma.$transaction(async (tx) => {
    const existing = await findByTokenHash(tx, oldHash);
    const now = new Date();

    // Missing token → nothing to revoke, but still suspicious. Reject.
    if (!existing) {
      logger.warn('refresh: token not found, rejecting');
      throw new CompromiseDetectedError();
    }

    // Expired → the session is genuinely over. Revoke the family defensively
    // (every token in it is past TTL anyway) and reject.
    if (existing.expiresAt < now) {
      await revokeFamily(tx, existing.familyId, 'compromised', now);
      await revokeSessionByFamilyId(tx, existing.familyId, 'compromised', now);
      logger.error(
        { familyId: existing.familyId, userId: existing.userId, reason: 'expired' },
        'refresh: expired token, family revoked',
      );
      throw new CompromiseDetectedError();
    }

    // Already revoked → distinguish a benign duplicate rotation from theft.
    //
    // Under READ COMMITTED the find→revoke→create sequence is NOT serialized
    // against a concurrent rotation of the SAME token: if an earlier rotation
    // has already committed by the time this caller's `findByTokenHash` runs,
    // we read `revokedAt` set (reason='rotated') and the optimistic
    // `revokeIfActive` guard below never even gets a chance. Treating that as
    // theft cascade-revokes the family and logs the user out — the production
    // "session expired right after entering" bug. Real-world triggers: a second
    // browser window (incognito shares cookies), the two independent client
    // refresh single-flights (lib/api/client.ts + lib/auth/refresh-client.ts),
    // the sync engine + UI both 401-ing at access-token expiry, or a network
    // retry of the refresh POST.
    //
    // So: a token revoked by a CLEAN rotation is the same legitimate client
    // racing/retrying when EITHER (a) it was rotated within
    // REFRESH_ROTATION_GRACE_SEC (short time grace for the common ms–seconds
    // race), OR (b) the rotation CHAIN head is still alive AND the rotation was
    // recent (within ROTATION_CHAIN_MAX_MS) — covering a slower network/backoff
    // retry while still bounding exposure. Both conditions are time-bounded on
    // purpose: an alive chain head proves the SESSION is alive, not that this
    // token wasn't stolen, so an unbounded chain check would let a stolen,
    // already-rotated token mint siblings undetected for the whole session.
    // Anything else — a non-'rotated' reason (e.g. an already 'compromised'
    // family), a dead chain head, or a replay past the bounds — is genuine
    // stolen-token replay → revoke the family.
    if (existing.revokedAt) {
      const revokedAgeMs = now.getTime() - existing.revokedAt.getTime();
      const rotatedWithinGrace =
        existing.revokedReason === 'rotated' && revokedAgeMs <= ROTATION_GRACE_MS;

      // Chain-aware check: follow `replacedByHash` to the replacement row. If it
      // exists, is not revoked, is not expired, AND the rotation is recent
      // enough, the chain is a live, recent legit duplicate/retry — not reuse of
      // a dead/old token. The recency bound is what keeps this from weakening
      // reuse detection for the lifetime of the session.
      let chainBenign = false;
      if (
        existing.revokedReason === 'rotated' &&
        existing.replacedByHash &&
        revokedAgeMs <= ROTATION_CHAIN_MAX_MS
      ) {
        const replacement = await findByTokenHash(tx, existing.replacedByHash);
        chainBenign =
          replacement !== null &&
          replacement.revokedAt === null &&
          replacement.expiresAt >= now;
      }

      if (rotatedWithinGrace || chainBenign) {
        logger.warn(
          {
            familyId: existing.familyId,
            userId: existing.userId,
            reason: chainBenign
              ? 'duplicate-rotation-chain-active'
              : 'duplicate-rotation-within-grace',
          },
          'refresh: benign duplicate of a just-rotated token, minting sibling',
        );
        const fresh = await issue(tx, {
          userId: existing.userId,
          userAgent: ctx.userAgent,
          ip: ctx.ip,
          familyId: existing.familyId,
        });
        return { ...fresh, userId: existing.userId };
      }
      await revokeFamily(tx, existing.familyId, 'compromised', now);
      // AUTH-005: cascade the aggregate session row so the admin viewer
      // reflects the compromise immediately.
      await revokeSessionByFamilyId(tx, existing.familyId, 'compromised', now);
      logger.error(
        { familyId: existing.familyId, userId: existing.userId, reason: 'reuse-after-grace' },
        'refresh: reuse detected, family revoked',
      );
      throw new CompromiseDetectedError();
    }

    // Generate the new token FIRST so we can stamp its hash onto the old row as
    // `replacedByHash` (the rotation-chain link). The SAME token is then
    // persisted below, so the chain pointer and the new row always agree.
    const newToken = generateOpaqueToken();
    const newTokenHash = hashToken(newToken);

    // Optimistic-concurrency revoke: only one racing caller flips revoked_at.
    // On the winning flip we also record the chain link (`replacedByHash`).
    const revoked = await revokeIfActiveWithReplacement(
      tx,
      oldHash,
      newTokenHash,
      'rotated',
      now,
    );
    if (revoked === 0) {
      // Lost the race — another request already rotated this exact token in
      // the same transaction. This is a CONCURRENT rotation (legitimate),
      // not theft. Mint another fresh token in the same family so this
      // caller isn't locked out; the previous caller already received its
      // new token. The family briefly has two active tokens (for the few
      // ms between the two rotations); acceptable vs. falsely killing the
      // whole session on a benign race. Real theft — re-using a token that
      // was already revoked by an *earlier* rotation — is still caught by
      // the `existing.revokedAt` check above (the read would see the prior
      // revokedAt before this transaction even started).
      logger.warn(
        { familyId: existing.familyId, userId: existing.userId, reason: 'concurrent-rotation' },
        'refresh: concurrent rotation, minting sibling token',
      );
      const fresh = await issue(tx, {
        userId: existing.userId,
        userAgent: ctx.userAgent,
        ip: ctx.ip,
        familyId: existing.familyId,
      });
      return { ...fresh, userId: existing.userId };
    }

    // Winner: persist the new token row using the SAME token whose hash was
    // just stamped onto the old row as `replacedByHash`.
    const fresh = await issue(tx, {
      userId: existing.userId,
      userAgent: ctx.userAgent,
      ip: ctx.ip,
      familyId: existing.familyId,
      token: newToken,
    });
    return { ...fresh, userId: existing.userId };
  });
}

/** Revoke every live refresh token for a user (logout-all / force-logout). */
export async function revokeAllForUser(
  prisma: PrismaClient,
  userId: string,
  reason: string,
): Promise<void> {
  const now = new Date();
  await revokeAllForUserRepo(prisma, userId, reason, now);
  // AUTH-005: cascade into the aggregate session rows so the admin
  // viewer shows "all sessions revoked" and so the `session` table does
  // not keep showing rows whose underlying tokens are now dead.
  await revokeAllSessionsForUser(prisma, userId, 'STAFF', reason, now);
}

/** Revoke a single presented refresh token (logout). Best-effort. */
export async function revokeRefreshToken(
  prisma: PrismaClient,
  token: string,
  reason: string,
): Promise<void> {
  await revokeIfActive(prisma, hashToken(token), reason, new Date());
}
