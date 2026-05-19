// Prisma access for `passkey_recovery_request` + helpers for the
// recovery-codes array on `user`.
import type { PrismaClient } from '@prisma/client';

export async function createRequest(
  prisma: PrismaClient,
  input: {
    userId: string;
    tokenHash: string;
    expiresAt: Date;
    ipAddress?: string;
    userAgent?: string;
  },
): Promise<void> {
  await prisma.passkey_recovery_request.create({
    data: {
      userId: input.userId,
      tokenHash: input.tokenHash,
      expiresAt: input.expiresAt,
      ipAddress: input.ipAddress ?? null,
      userAgent: input.userAgent ?? null,
    },
  });
}

export async function findActiveByTokenHash(
  prisma: PrismaClient,
  tokenHash: string,
): Promise<{ id: string; userId: string; expiresAt: Date; consumedAt: Date | null } | null> {
  return prisma.passkey_recovery_request.findFirst({
    where: { tokenHash, consumedAt: null },
    select: { id: true, userId: true, expiresAt: true, consumedAt: true },
  });
}

export async function markConsumed(prisma: PrismaClient, id: string): Promise<void> {
  await prisma.passkey_recovery_request.update({
    where: { id },
    data: { consumedAt: new Date() },
  });
}

// Conditional update — only succeeds if the row hasn't already been consumed
// by a concurrent caller. Returns true on success, false if another flow won
// the race. Callers MUST short-circuit on false to avoid double-emitting
// tokens from a single magic-link.
export async function tryMarkConsumed(prisma: PrismaClient, id: string): Promise<boolean> {
  const result = await prisma.passkey_recovery_request.updateMany({
    where: { id, consumedAt: null },
    data: { consumedAt: new Date() },
  });
  return result.count === 1;
}

// 24h cool-down per the proposal — count outstanding (unconsumed,
// not-yet-expired) requests for the user. Consumed / expired rows stay in
// the table for forensic audit but no longer block future requests, so a
// user who consumes a link and then realises they need another can request
// one (subject to the Redis per-email cool-down).
const COOLDOWN_MS = 24 * 60 * 60 * 1000;

export async function countRecentRequests(
  prisma: PrismaClient,
  userId: string,
): Promise<number> {
  const since = new Date(Date.now() - COOLDOWN_MS);
  return prisma.passkey_recovery_request.count({
    where: {
      userId,
      createdAt: { gte: since },
      consumedAt: null,
      expiresAt: { gt: new Date() },
    },
  });
}

// ─── Recovery codes array on `user` ──────────────────────────────────────────

export async function setRecoveryCodes(
  prisma: PrismaClient,
  userId: string,
  hashes: string[],
): Promise<void> {
  await prisma.user.update({
    where: { id: userId },
    data: {
      passkeyRecoveryCodesHash: hashes,
      passkeyRecoveryGeneratedAt: new Date(),
      updatedAt: Date.now(),
    },
  });
}

export async function consumeRecoveryCodeAtIndex(
  prisma: PrismaClient,
  userId: string,
  remaining: string[],
): Promise<void> {
  await prisma.user.update({
    where: { id: userId },
    data: { passkeyRecoveryCodesHash: remaining, updatedAt: Date.now() },
  });
}
