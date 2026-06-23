// Refresh-token repository (Sync v2 / F4, AUTH-002).
//
// ONE file per Prisma model (`refresh_token`). Encapsulates the opaque
// refresh-token queries used by `auth-refresh.service.ts`:
//   - create a new token row (login + rotation)
//   - look one up by its SHA-256 hash (rotation / reuse-detection)
//   - mark a single token revoked
//   - cascade-revoke an entire family (reuse-detection / logout-all)
//
// Tokens are stored hashed (SHA-256, hex) — the plaintext opaque token is only
// ever sent to the client in the httpOnly cookie. The service maps these rows
// to DTOs; the route handlers translate errors to HTTP.
import type { Prisma, PrismaClient, refresh_token } from '@prisma/client';

export type RefreshTokenRow = refresh_token;

/** Tx-or-client — repository functions accept either so the service can wrap
 *  the find→revoke→create sequence in a single `$transaction`. */
type Db = PrismaClient | Prisma.TransactionClient;

export interface CreateRefreshTokenData {
  userId: string;
  familyId: string;
  tokenHash: string;
  userAgent: string | null;
  ipHash: string | null;
  expiresAt: Date;
}

export async function createRefreshToken(
  db: Db,
  data: CreateRefreshTokenData,
): Promise<RefreshTokenRow> {
  return db.refresh_token.create({ data });
}

export async function findByTokenHash(
  db: Db,
  tokenHash: string,
): Promise<RefreshTokenRow | null> {
  return db.refresh_token.findUnique({ where: { tokenHash } });
}

/**
 * Revoke a single token, but only if it is still live (`revokedAt` null).
 * Returns the number of rows affected (0 = already revoked / not found),
 * which the service uses as the optimistic-concurrency guard so that two
 * concurrent rotations of the same token cannot both succeed.
 */
export async function revokeIfActive(
  db: Db,
  tokenHash: string,
  reason: string,
  now: Date,
): Promise<number> {
  const { count } = await db.refresh_token.updateMany({
    where: { tokenHash, revokedAt: null },
    data: { revokedAt: now, revokedReason: reason },
  });
  return count;
}

/**
 * Like {@link revokeIfActive}, but also stamps the OLD row with the hash of the
 * token that replaces it (`replacedByHash`). This links a rotation into a chain
 * so a later duplicate/retry can be recognised as benign by following the chain
 * head (chain-aware reuse detection) rather than relying solely on a time grace.
 * Returns the number of rows affected (0 = already revoked / not found), used by
 * the service as the optimistic-concurrency guard.
 */
export async function revokeIfActiveWithReplacement(
  db: Db,
  oldHash: string,
  replacedByHash: string,
  reason: string,
  now: Date,
): Promise<number> {
  const { count } = await db.refresh_token.updateMany({
    where: { tokenHash: oldHash, revokedAt: null },
    data: { revokedAt: now, revokedReason: reason, replacedByHash },
  });
  return count;
}

/** Cascade-revoke every live token in a family (reuse-detection / logout-all). */
export async function revokeFamily(
  db: Db,
  familyId: string,
  reason: string,
  now: Date,
): Promise<number> {
  const { count } = await db.refresh_token.updateMany({
    where: { familyId, revokedAt: null },
    data: { revokedAt: now, revokedReason: reason },
  });
  return count;
}

/** Revoke every live token for a user (full logout / kill-switch). */
export async function revokeAllForUser(
  db: Db,
  userId: string,
  reason: string,
  now: Date,
): Promise<number> {
  const { count } = await db.refresh_token.updateMany({
    where: { userId, revokedAt: null },
    data: { revokedAt: now, revokedReason: reason },
  });
  return count;
}
