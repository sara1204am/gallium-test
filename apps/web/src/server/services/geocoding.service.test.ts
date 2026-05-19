import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../env', () => ({
  env: {
    GEOCODING_PROVIDER: 'stub',
    GEOCODING_USER_AGENT: 'test/1.0',
  },
}));

import { geocode } from './geocoding.service';

function mkCtx() {
  const store = new Map<string, string>();
  const redis = {
    get: vi.fn(async (k: string) => store.get(k) ?? null),
    set: vi.fn(async (k: string, v: string) => {
      store.set(k, v);
      return 'OK' as const;
    }),
  };
  const logger = {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    child: () => logger,
  };
  return { redis: redis as unknown as Parameters<typeof geocode>[0]['redis'], logger: logger as never };
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe('geocode (stub provider)', () => {
  it('returns deterministic coordinates for the same address', async () => {
    const ctx = mkCtx();
    const a = await geocode(ctx, '1600 Amphitheatre Parkway, Mountain View, CA');
    const b = await geocode(ctx, '1600 Amphitheatre Parkway, Mountain View, CA');
    expect(a).not.toBeNull();
    expect(b).toEqual(a);
  });

  it('produces different coordinates for different addresses', async () => {
    const ctx = mkCtx();
    const a = await geocode(ctx, '1600 Amphitheatre Parkway');
    const b = await geocode(ctx, '1 Infinite Loop');
    expect(a).not.toEqual(b);
  });

  it('normalises whitespace and case for cache equivalence', async () => {
    const ctx = mkCtx();
    const a = await geocode(ctx, 'Plaza Mayor, MADRID');
    const b = await geocode(ctx, '  plaza  mayor,   madrid  ');
    expect(a).toEqual(b);
  });

  it('keeps latitude within [-85, 85] and longitude within [-180, 180]', async () => {
    const ctx = mkCtx();
    for (const addr of ['a place', 'another place', 'third place', 'fourth']) {
      const r = await geocode(ctx, addr);
      expect(r).not.toBeNull();
      expect(r?.latitude).toBeGreaterThanOrEqual(-85);
      expect(r?.latitude).toBeLessThanOrEqual(85);
      expect(r?.longitude).toBeGreaterThanOrEqual(-180);
      expect(r?.longitude).toBeLessThanOrEqual(180);
    }
  });

  it('returns null for addresses shorter than 3 characters', async () => {
    const ctx = mkCtx();
    expect(await geocode(ctx, '')).toBeNull();
    expect(await geocode(ctx, '  ')).toBeNull();
    expect(await geocode(ctx, 'ab')).toBeNull();
  });

  it('uses the Redis cache on the second call', async () => {
    const ctx = mkCtx();
    await geocode(ctx, 'Calle Alcalá 1, Madrid');
    expect(ctx.redis.set).toHaveBeenCalledTimes(1);
    await geocode(ctx, 'Calle Alcalá 1, Madrid');
    // Second call must NOT call set again — it should hit the cache.
    expect(ctx.redis.set).toHaveBeenCalledTimes(1);
    // And get must be called twice (one miss + one hit).
    expect(ctx.redis.get).toHaveBeenCalledTimes(2);
  });

  it('still returns a result if Redis fails', async () => {
    const ctx = mkCtx();
    (ctx.redis.get as ReturnType<typeof vi.fn>).mockRejectedValueOnce(new Error('redis down'));
    const r = await geocode(ctx, 'Plaza de la Villa');
    expect(r).not.toBeNull();
    expect(r?.provider).toBe('stub');
  });
});
