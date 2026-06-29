import { beforeEach, describe, expect, it, vi } from 'vitest';

// bcrypt: hash is async + slow with cost 12. Stub it so the suite stays fast
// and deterministic; the service's branching (compare match/no-match) is what
// we test, not bcrypt's internals.
vi.mock('bcryptjs', () => ({
  default: {
    hash: vi.fn(async () => 'hashed'),
    compare: vi.fn(async () => true),
  },
}));

const { prismaMock } = vi.hoisted(() => ({
  prismaMock: {
    reportApiKey: {
      create: vi.fn(),
      findFirst: vi.fn(),
      findUnique: vi.fn(),
      update: vi.fn(),
      findMany: vi.fn(),
    },
  },
}));
vi.mock('@/server/prisma', () => ({ prisma: prismaMock }));

import bcrypt from 'bcryptjs';
import {
  createApiKey,
  verifyApiKey,
  revokeApiKey,
  listApiKeys,
} from './report-api-key.service';
import { ForbiddenError, NotFoundError, UnauthorizedError } from '../http/errors';

const future = new Date(Date.now() + 86_400_000);

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(bcrypt.compare).mockResolvedValue(true as never);
});

describe('createApiKey', () => {
  it('returns the plaintext key once and persists only the hash', async () => {
    prismaMock.reportApiKey.create.mockResolvedValue({
      id: 'k1',
      name: 'CI',
      prefix: 'sk_xxxxxx',
      allowedSlugs: ['s1'],
      expiresAt: null,
    });
    const res = await createApiKey({ name: 'CI', allowedSlugs: ['s1'], ownerId: 'u1' });
    expect(res.fullKey).toMatch(/^sk_[0-9a-f]+$/);
    expect(res.id).toBe('k1');
    // The persisted record carries keyHash, never the raw key.
    const data = prismaMock.reportApiKey.create.mock.calls[0]![0].data;
    expect(data.keyHash).toBe('hashed');
    expect(data.rateLimit).toBe(60); // default
    expect(data).not.toHaveProperty('fullKey');
  });

  it('honours an explicit rateLimit + expiresAt', async () => {
    prismaMock.reportApiKey.create.mockResolvedValue({
      id: 'k2', name: 'N', prefix: 'p', allowedSlugs: [], expiresAt: future,
    });
    await createApiKey({ name: 'N', allowedSlugs: [], ownerId: 'u1', rateLimit: 5, expiresAt: future });
    const data = prismaMock.reportApiKey.create.mock.calls[0]![0].data;
    expect(data.rateLimit).toBe(5);
    expect(data.expiresAt).toBe(future);
  });
});

describe('verifyApiKey', () => {
  const fullKey = 'sk_abcdef0123456789';

  it('rejects a too-short key without hitting the DB', async () => {
    await expect(verifyApiKey('short', 'slug')).rejects.toBeInstanceOf(UnauthorizedError);
    expect(prismaMock.reportApiKey.findFirst).not.toHaveBeenCalled();
  });

  it('rejects an unknown prefix', async () => {
    prismaMock.reportApiKey.findFirst.mockResolvedValue(null);
    await expect(verifyApiKey(fullKey, 'slug')).rejects.toMatchObject({ code: 'invalid_api_key' });
  });

  it('rejects when the bcrypt compare fails', async () => {
    prismaMock.reportApiKey.findFirst.mockResolvedValue({ id: 'k', keyHash: 'h', allowedSlugs: ['slug'], rateLimit: 60, expiresAt: null });
    vi.mocked(bcrypt.compare).mockResolvedValue(false as never);
    await expect(verifyApiKey(fullKey, 'slug')).rejects.toMatchObject({ code: 'invalid_api_key' });
  });

  it('rejects an expired key', async () => {
    prismaMock.reportApiKey.findFirst.mockResolvedValue({
      id: 'k', keyHash: 'h', allowedSlugs: ['slug'], rateLimit: 60, expiresAt: new Date(0),
    });
    await expect(verifyApiKey(fullKey, 'slug')).rejects.toMatchObject({ code: 'api_key_expired' });
  });

  it('forbids a slug the key is not allowed to use', async () => {
    prismaMock.reportApiKey.findFirst.mockResolvedValue({
      id: 'k', keyHash: 'h', allowedSlugs: ['other'], rateLimit: 60, expiresAt: null,
    });
    await expect(verifyApiKey(fullKey, 'slug')).rejects.toMatchObject({
      constructor: ForbiddenError, code: 'slug_not_allowed',
    });
  });

  it('returns the keyRecord + stamps lastUsedAt on success', async () => {
    prismaMock.reportApiKey.findFirst.mockResolvedValue({
      id: 'k', keyHash: 'h', allowedSlugs: ['slug'], rateLimit: 42, expiresAt: future,
    });
    const res = await verifyApiKey(fullKey, 'slug');
    expect(res.keyRecord).toMatchObject({ id: 'k', rateLimit: 42 });
    expect(prismaMock.reportApiKey.update).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 'k' }, data: { lastUsedAt: expect.any(Date) } }),
    );
  });
});

describe('revokeApiKey', () => {
  it('throws NotFound when the key is absent', async () => {
    prismaMock.reportApiKey.findUnique.mockResolvedValue(null);
    await expect(revokeApiKey('k', 'u1')).rejects.toBeInstanceOf(NotFoundError);
  });

  it('forbids revoking another owner key', async () => {
    prismaMock.reportApiKey.findUnique.mockResolvedValue({ id: 'k', ownerId: 'someone-else' });
    await expect(revokeApiKey('k', 'u1')).rejects.toMatchObject({
      constructor: ForbiddenError, code: 'not_your_api_key',
    });
  });

  it('soft-deletes by setting expiresAt to the epoch', async () => {
    prismaMock.reportApiKey.findUnique.mockResolvedValue({ id: 'k', ownerId: 'u1' });
    await revokeApiKey('k', 'u1');
    expect(prismaMock.reportApiKey.update).toHaveBeenCalledWith({
      where: { id: 'k' }, data: { expiresAt: new Date(0) },
    });
  });
});

describe('listApiKeys', () => {
  it('filters by owner and excludes epoch-revoked rows', async () => {
    prismaMock.reportApiKey.findMany.mockResolvedValue([{ id: 'k' }]);
    const res = await listApiKeys('u1');
    expect(res).toEqual([{ id: 'k' }]);
    expect(prismaMock.reportApiKey.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { ownerId: 'u1', NOT: { expiresAt: new Date(0) } } }),
    );
  });
});
