import bcrypt from 'bcryptjs';
import { randomBytes } from 'node:crypto';
import { prisma } from '@/server/prisma';
import { NotFoundError, ForbiddenError, UnauthorizedError } from '@/server/http/errors';

const BCRYPT_COST = 12;
const PREFIX_LENGTH = 10;
const KEY_BYTES = 32;

export interface CreateApiKeyInput {
  name: string;
  allowedSlugs: string[];
  rateLimit?: number;
  expiresAt?: Date;
  ownerId: string;
}

export interface CreateApiKeyResult {
  id: string;
  name: string;
  prefix: string;
  allowedSlugs: string[];
  expiresAt: Date | null;
  /** Full key — shown ONCE, never stored in plaintext */
  fullKey: string;
}

export interface VerifyApiKeyResult {
  keyRecord: {
    id: string;
    allowedSlugs: string[];
    rateLimit: number;
    expiresAt: Date | null;
  };
}

export async function createApiKey(input: CreateApiKeyInput): Promise<CreateApiKeyResult> {
  const rawKey = `sk_${randomBytes(KEY_BYTES).toString('hex')}`;
  const prefix = rawKey.slice(0, PREFIX_LENGTH);
  const keyHash = await bcrypt.hash(rawKey, BCRYPT_COST);

  const record = await prisma.reportApiKey.create({
    data: {
      name: input.name,
      keyHash,
      prefix,
      allowedSlugs: input.allowedSlugs,
      rateLimit: input.rateLimit ?? 60,
      ownerId: input.ownerId,
      expiresAt: input.expiresAt ?? null,
    },
  });

  return {
    id: record.id,
    name: record.name,
    prefix: record.prefix,
    allowedSlugs: record.allowedSlugs,
    expiresAt: record.expiresAt,
    fullKey: rawKey,
  };
}

export async function verifyApiKey(
  fullKey: string,
  requiredSlug: string,
): Promise<VerifyApiKeyResult> {
  if (!fullKey || fullKey.length < PREFIX_LENGTH) {
    throw new UnauthorizedError('invalid_api_key');
  }

  const prefix = fullKey.slice(0, PREFIX_LENGTH);
  const record = await prisma.reportApiKey.findFirst({ where: { prefix } });

  if (!record) throw new UnauthorizedError('invalid_api_key');

  const match = await bcrypt.compare(fullKey, record.keyHash);
  if (!match) throw new UnauthorizedError('invalid_api_key');

  if (record.expiresAt && record.expiresAt < new Date()) {
    throw new UnauthorizedError('api_key_expired');
  }

  if (!record.allowedSlugs.includes(requiredSlug)) {
    throw new ForbiddenError('slug_not_allowed');
  }

  await prisma.reportApiKey.update({
    where: { id: record.id },
    data: { lastUsedAt: new Date() },
  });

  return {
    keyRecord: {
      id: record.id,
      allowedSlugs: record.allowedSlugs,
      rateLimit: record.rateLimit,
      expiresAt: record.expiresAt,
    },
  };
}

export async function revokeApiKey(id: string, ownerId: string): Promise<void> {
  const record = await prisma.reportApiKey.findUnique({ where: { id } });
  if (!record) throw new NotFoundError('api_key_not_found');
  if (record.ownerId !== ownerId) throw new ForbiddenError('not_your_api_key');

  // Soft delete: set expiresAt to past so verifyApiKey rejects it immediately
  await prisma.reportApiKey.update({
    where: { id },
    data: { expiresAt: new Date(0) },
  });
}

export async function listApiKeys(ownerId: string) {
  return prisma.reportApiKey.findMany({
    where: { ownerId, NOT: { expiresAt: new Date(0) } },
    select: {
      id: true,
      name: true,
      prefix: true,
      allowedSlugs: true,
      rateLimit: true,
      lastUsedAt: true,
      expiresAt: true,
      createdAt: true,
    },
    orderBy: { createdAt: 'desc' },
  });
}
