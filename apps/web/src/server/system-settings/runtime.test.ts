import { describe, it, expect, vi } from 'vitest';

vi.mock('../redis', () => ({
  redis: {
    get: vi.fn(async () => null),
    set: vi.fn(async () => 'OK'),
  },
}));

import { runtimeValue, getRuntimeValue } from './runtime';
import type { RequestContext } from '../http/context';

describe('runtimeValue', () => {
  it('returns the code default (D8) when the key is absent or null', () => {
    expect(runtimeValue({}, 'search_max_limit')).toBe(50);
    expect(runtimeValue({ search_max_limit: null }, 'search_max_limit')).toBe(50);
    expect(runtimeValue({}, 'cache_ttl_catalog')).toBe(600);
  });

  it('returns the stored value when present', () => {
    expect(runtimeValue({ search_max_limit: 200 }, 'search_max_limit')).toBe(200);
    expect(runtimeValue({ default_phone_region: 'ES' }, 'default_phone_region')).toBe('ES');
  });
});

describe('getRuntimeValue fail-safe (D3)', () => {
  it('falls back to the code default when Postgres is unreachable', async () => {
    const ctx = {
      prisma: {
        system_setting: {
          findMany: vi.fn(async () => {
            throw new Error('db down');
          }),
        },
      },
    } as unknown as RequestContext;
    expect(await getRuntimeValue(ctx, 'cache_ttl_catalog')).toBe(600);
    expect(await getRuntimeValue(ctx, 'upload_max_bytes_dms')).toBe(100);
  });

  it('returns the stored value when the row exists', async () => {
    const ctx = {
      prisma: {
        system_setting: {
          findMany: vi.fn(async () => [{ key: 'cache_ttl_catalog', value: 999 }]),
        },
      },
    } as unknown as RequestContext;
    expect(await getRuntimeValue(ctx, 'cache_ttl_catalog')).toBe(999);
  });
});
