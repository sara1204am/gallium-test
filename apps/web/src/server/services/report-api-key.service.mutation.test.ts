import { beforeEach, describe, expect, it, vi } from 'vitest';

// Same mock harness as report-api-key.service.test.ts: stub bcrypt (slow at
// cost 12) and the prisma client so the suite stays fast + deterministic.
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
import { createApiKey, verifyApiKey } from './report-api-key.service';
import { UnauthorizedError } from '../http/errors';

const PREFIX_LENGTH = 10;

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(bcrypt.compare).mockResolvedValue(true as never);
});

describe('createApiKey — exact created-key shape (L38/L39/L40/L42-52/L54-61)', () => {
  it('builds rawKey/prefix/hash-input exactly and stores them verbatim', async () => {
    prismaMock.reportApiKey.create.mockImplementation(async ({ data }: { data: Record<string, unknown> }) => ({
      id: 'k1',
      name: data.name,
      prefix: data.prefix,
      allowedSlugs: data.allowedSlugs,
      expiresAt: data.expiresAt,
      rateLimit: data.rateLimit,
    }));

    const res = await createApiKey({
      name: 'CI',
      allowedSlugs: ['s1', 's2'],
      ownerId: 'u1',
    });

    // rawKey shape: literal 'sk_' (L38 StringLiteral) + 64 hex chars (32 bytes).
    expect(res.fullKey).toMatch(/^sk_[0-9a-f]{64}$/);
    expect(res.fullKey.length).toBe(3 + 64);

    // prefix = rawKey.slice(0, PREFIX_LENGTH) — L39 MethodExpression/args.
    // First 10 chars = 'sk_' + 7 hex chars; must be a true prefix of fullKey.
    expect(res.prefix).toBe(res.fullKey.slice(0, PREFIX_LENGTH));
    expect(res.prefix.length).toBe(PREFIX_LENGTH);
    expect(res.prefix.startsWith('sk_')).toBe(true);

    const arg = prismaMock.reportApiKey.create.mock.calls[0]![0];
    expect(arg).toEqual({
      data: {
        name: 'CI',
        keyHash: 'hashed',
        prefix: res.prefix,
        allowedSlugs: ['s1', 's2'],
        rateLimit: 60,
        ownerId: 'u1',
        expiresAt: null,
      },
    });

    // bcrypt.hash is fed the RAW key (not the prefix) at cost 12 — L40.
    expect(bcrypt.hash).toHaveBeenCalledWith(res.fullKey, 12);

    // Returned DTO mirrors the stored record exactly (L54-61).
    expect(res).toEqual({
      id: 'k1',
      name: 'CI',
      prefix: res.prefix,
      allowedSlugs: ['s1', 's2'],
      expiresAt: null,
      fullKey: res.fullKey,
    });
  });
});

describe('verifyApiKey — L68 length boundary (< vs <=)', () => {
  // A record exists for any prefix so the only thing that can reject a
  // length-PREFIX_LENGTH key is the guard itself.
  function stubRecord() {
    prismaMock.reportApiKey.findFirst.mockResolvedValue({
      id: 'k',
      keyHash: 'h',
      allowedSlugs: ['slug'],
      rateLimit: 60,
      expiresAt: null,
    });
  }

  it('does NOT reject a key whose length is EXACTLY PREFIX_LENGTH', async () => {
    stubRecord();
    const key = 'a'.repeat(PREFIX_LENGTH); // length 10 — kills `< -> <=`
    expect(key.length).toBe(PREFIX_LENGTH);
    await expect(verifyApiKey(key, 'slug')).resolves.toMatchObject({
      keyRecord: { id: 'k' },
    });
    // Reached the DB: the guard let it through, and the prefix is the whole key.
    expect(prismaMock.reportApiKey.findFirst).toHaveBeenCalledWith({
      where: { prefix: key },
    });
  });

  it('rejects a key one char shorter than PREFIX_LENGTH without hitting the DB', async () => {
    stubRecord();
    const key = 'a'.repeat(PREFIX_LENGTH - 1); // length 9
    await expect(verifyApiKey(key, 'slug')).rejects.toBeInstanceOf(UnauthorizedError);
    expect(prismaMock.reportApiKey.findFirst).not.toHaveBeenCalled();
  });

  it('rejects an empty key (falsy guard) without hitting the DB', async () => {
    stubRecord();
    await expect(verifyApiKey('', 'slug')).rejects.toMatchObject({ code: 'invalid_api_key' });
    expect(prismaMock.reportApiKey.findFirst).not.toHaveBeenCalled();
  });
});

describe('verifyApiKey — L72 prefix slice', () => {
  it('queries findFirst with the first PREFIX_LENGTH chars of the key', async () => {
    const fullKey = 'sk_abcdef0123456789'; // 19 chars
    prismaMock.reportApiKey.findFirst.mockResolvedValue({
      id: 'k', keyHash: 'h', allowedSlugs: ['slug'], rateLimit: 60, expiresAt: null,
    });
    await verifyApiKey(fullKey, 'slug');
    expect(prismaMock.reportApiKey.findFirst).toHaveBeenCalledWith({
      where: { prefix: fullKey.slice(0, PREFIX_LENGTH) },
    });
    // Concretely: 'sk_abcdef0' — not the whole key, not empty.
    expect(prismaMock.reportApiKey.findFirst).toHaveBeenCalledWith({
      where: { prefix: 'sk_abcdef0' },
    });
  });
});

describe('verifyApiKey — L80 expiry boundary (< vs <=)', () => {
  const fullKey = 'sk_abcdef0123456789';

  function stubExpiry(expiresAt: Date | null) {
    prismaMock.reportApiKey.findFirst.mockResolvedValue({
      id: 'k', keyHash: 'h', allowedSlugs: ['slug'], rateLimit: 60, expiresAt,
    });
  }

  it('rejects a clearly-past expiry as expired', async () => {
    stubExpiry(new Date(Date.now() - 60_000));
    await expect(verifyApiKey(fullKey, 'slug')).rejects.toMatchObject({ code: 'api_key_expired' });
  });

  it('accepts a clearly-future expiry as valid', async () => {
    const expiresAt = new Date(Date.now() + 86_400_000);
    stubExpiry(expiresAt);
    await expect(verifyApiKey(fullKey, 'slug')).resolves.toMatchObject({
      keyRecord: { expiresAt },
    });
  });

  it('accepts an expiry effectively equal to "now" (boundary: strict < not <=)', async () => {
    // expiresAt is captured, then the service compares against a LATER new Date().
    // With strict `<` this is "past" -> expired; the mutant `<=` would also expire it.
    // To distinguish, freeze time so the in-service `new Date()` equals expiresAt:
    // strict `<` => NOT expired (valid), `<=` => expired. So a valid outcome here
    // kills the `< -> <=` mutant.
    const now = new Date('2030-01-01T00:00:00.000Z');
    vi.useFakeTimers();
    vi.setSystemTime(now);
    try {
      stubExpiry(new Date(now.getTime()));
      await expect(verifyApiKey(fullKey, 'slug')).resolves.toMatchObject({
        keyRecord: { id: 'k' },
      });
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('verifyApiKey — L93-100 success DTO is fully populated (no {} / flipped bools)', () => {
  const fullKey = 'sk_abcdef0123456789';

  it('returns every keyRecord field verbatim and stamps lastUsedAt', async () => {
    const expiresAt = new Date('2031-05-05T00:00:00.000Z');
    prismaMock.reportApiKey.findFirst.mockResolvedValue({
      id: 'rec-id-7',
      keyHash: 'h',
      allowedSlugs: ['slug', 'other'],
      rateLimit: 42,
      expiresAt,
      ownerId: 'owner-should-not-leak',
      keyHashShouldNotLeak: 'x',
    });

    const res = await verifyApiKey(fullKey, 'slug');

    // Exact whole-object equality: emptying it ({}) or dropping any field fails.
    expect(res).toEqual({
      keyRecord: {
        id: 'rec-id-7',
        allowedSlugs: ['slug', 'other'],
        rateLimit: 42,
        expiresAt,
      },
    });
    // keyHash / ownerId must NOT be forwarded into the DTO.
    expect(res.keyRecord).not.toHaveProperty('keyHash');
    expect(res.keyRecord).not.toHaveProperty('ownerId');

    // lastUsedAt stamp (L88-91) — exact where + a Date value.
    const updateArg = prismaMock.reportApiKey.update.mock.calls[0]![0];
    expect(updateArg.where).toEqual({ id: 'rec-id-7' });
    expect(updateArg.data.lastUsedAt).toBeInstanceOf(Date);
  });

  it('forwards a null expiresAt (not coerced/dropped)', async () => {
    prismaMock.reportApiKey.findFirst.mockResolvedValue({
      id: 'k', keyHash: 'h', allowedSlugs: ['slug'], rateLimit: 1, expiresAt: null,
    });
    const res = await verifyApiKey(fullKey, 'slug');
    expect(res.keyRecord.expiresAt).toBeNull();
    expect(res.keyRecord.rateLimit).toBe(1);
  });
});
