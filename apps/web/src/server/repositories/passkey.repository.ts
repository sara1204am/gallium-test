// Prisma access for `passkey_credential` and `passkey_challenge`.
import type { PrismaClient } from '@prisma/client';
import {
  bytesToB64url,
  parseTransports,
  serializeTransports,
  type StoredCredentialForVerify,
  type ExistingCredentialSummary,
} from '../auth/passkey';
import type { AuthenticatorTransportFuture } from '@simplewebauthn/types';

export async function listForUser(prisma: PrismaClient, userId: string): Promise<ExistingCredentialSummary[]> {
  const rows = await prisma.passkey_credential.findMany({
    where: { userId },
    select: { id: true, transports: true },
  });
  return rows.map((r) => ({ id: r.id, transports: parseTransports(r.transports) }));
}

export interface PasskeyMeta {
  id: string;
  nickname: string | null;
  credentialDeviceType: string | null;
  credentialBackedUp: boolean | null;
  createdAt: Date;
  lastUsedAt: Date | null;
  transports: string[] | null;
}

export async function listWithMetaForUser(prisma: PrismaClient, userId: string): Promise<PasskeyMeta[]> {
  const rows = await prisma.passkey_credential.findMany({
    where: { userId },
    orderBy: { createdAt: 'asc' },
    select: {
      id: true,
      nickname: true,
      credentialDeviceType: true,
      credentialBackedUp: true,
      createdAt: true,
      lastUsedAt: true,
      transports: true,
    },
  });
  return rows.map((r) => ({
    ...r,
    transports: parseTransports(r.transports) ?? null,
  }));
}

export async function findById(
  prisma: PrismaClient,
  credentialId: string,
): Promise<{ credential: StoredCredentialForVerify; userId: string } | null> {
  const row = await prisma.passkey_credential.findUnique({
    where: { id: credentialId },
    select: { id: true, userId: true, publicKey: true, counter: true, transports: true },
  });
  if (!row) return null;
  return {
    userId: row.userId,
    credential: {
      id: row.id,
      publicKeyB64: row.publicKey,
      counter: row.counter,
      transports: parseTransports(row.transports),
    },
  };
}

export interface CreateCredentialInput {
  id: string; // base64url
  userId: string;
  publicKey: Uint8Array;
  counter: number;
  transports?: AuthenticatorTransportFuture[];
  aaguid?: string;
  credentialDeviceType?: string;
  credentialBackedUp?: boolean;
  nickname?: string;
}

export async function createCredential(prisma: PrismaClient, input: CreateCredentialInput): Promise<void> {
  await prisma.passkey_credential.create({
    data: {
      id: input.id,
      userId: input.userId,
      publicKey: bytesToB64url(input.publicKey),
      counter: input.counter,
      transports: serializeTransports(input.transports),
      aaguid: input.aaguid ?? null,
      credentialDeviceType: input.credentialDeviceType ?? null,
      credentialBackedUp: input.credentialBackedUp ?? false,
      nickname: input.nickname ?? null,
    },
  });
}

// Conditional update: only bump the counter forward, never sideways or back.
// Returns true on success; false if a concurrent auth already moved the
// counter to >= the value we're trying to write. The caller MUST treat false
// as a verification failure so a single signed assertion can't be replayed
// across racing requests.
//
// Special case: WebAuthn allows authenticators to not implement a counter
// (CTAP2 platform authenticators often always emit 0). When `counter === 0`
// we skip the monotonic guard and just refresh `lastUsedAt`; that's
// consistent with the spec since the assertion's own challenge-binding is
// the replay defence in that mode.
export async function updateCounterAndUsage(
  prisma: PrismaClient,
  credentialId: string,
  counter: number,
): Promise<boolean> {
  if (counter === 0) {
    await prisma.passkey_credential.update({
      where: { id: credentialId },
      data: { lastUsedAt: new Date() },
    });
    return true;
  }
  const result = await prisma.passkey_credential.updateMany({
    where: { id: credentialId, counter: { lt: counter } },
    data: { counter, lastUsedAt: new Date() },
  });
  return result.count === 1;
}

export async function deleteAllForUser(prisma: PrismaClient, userId: string): Promise<number> {
  const r = await prisma.passkey_credential.deleteMany({ where: { userId } });
  return r.count;
}

/** Delete a single credential, scoped to its owner. Returns rows affected (0 or 1). */
export async function deleteByIdForUser(
  prisma: PrismaClient,
  userId: string,
  id: string,
): Promise<number> {
  const r = await prisma.passkey_credential.deleteMany({ where: { id, userId } });
  return r.count;
}

export async function countForUser(prisma: PrismaClient, userId: string): Promise<number> {
  return prisma.passkey_credential.count({ where: { userId } });
}

// ─── Challenges ───────────────────────────────────────────────────────────────

export type ChallengeType = 'register' | 'authenticate' | 'reauth';

export async function storeChallenge(
  prisma: PrismaClient,
  userId: string,
  type: ChallengeType,
  challenge: string,
): Promise<void> {
  await prisma.$transaction([
    prisma.passkey_challenge.deleteMany({ where: { userId, type } }),
    prisma.passkey_challenge.create({ data: { userId, type, challenge } }),
  ]);
}

const CHALLENGE_TTL_MS = 5 * 60 * 1000; // 5 minutes

export async function consumeChallenge(
  prisma: PrismaClient,
  userId: string,
  type: ChallengeType,
): Promise<string | null> {
  const row = await prisma.passkey_challenge.findFirst({
    where: { userId, type },
    orderBy: { createdAt: 'desc' },
  });
  if (!row) return null;
  await prisma.passkey_challenge.deleteMany({ where: { userId, type } });
  if (Date.now() - row.createdAt.getTime() > CHALLENGE_TTL_MS) return null;
  return row.challenge;
}
