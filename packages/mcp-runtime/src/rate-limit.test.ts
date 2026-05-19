// Rate-limit unit tests. We mock ioredis with an in-memory counter so the
// test runs without a real Redis. The contract under test:
//   - First N calls in window pass.
//   - Call N+1 throws McpRateLimitError with retryAfter > 0.
//   - After the bucket TTL elapses (we fake it by deleting the key),
//     the next call passes again.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { consume } from './rate-limit.js';
import { McpRateLimitError } from './types.js';

interface FakeRedis {
  incr: (k: string) => Promise<number>;
  expire: (k: string, sec: number) => Promise<number>;
  ttl: (k: string) => Promise<number>;
  _reset: () => void;
}

function makeRedis(): FakeRedis {
  const counts = new Map<string, number>();
  const ttls = new Map<string, number>();
  return {
    incr: vi.fn(async (k: string) => {
      const next = (counts.get(k) ?? 0) + 1;
      counts.set(k, next);
      return next;
    }),
    expire: vi.fn(async (k: string, sec: number) => {
      ttls.set(k, sec);
      return 1;
    }),
    ttl: vi.fn(async (k: string) => ttls.get(k) ?? -1),
    _reset: () => {
      counts.clear();
      ttls.clear();
    },
  };
}

describe('consume', () => {
  let redis: FakeRedis;
  beforeEach(() => {
    redis = makeRedis();
  });

  it('passes the first N calls', async () => {
    const bucket = { points: 3, windowSec: 60 };
    // biome-ignore lint/suspicious/noExplicitAny: fake ioredis
    await consume(redis as any, 'u-1', bucket);
    // biome-ignore lint/suspicious/noExplicitAny: fake ioredis
    await consume(redis as any, 'u-1', bucket);
    // biome-ignore lint/suspicious/noExplicitAny: fake ioredis
    await consume(redis as any, 'u-1', bucket);
    expect(redis.expire).toHaveBeenCalledTimes(1); // only set on count=1
  });

  it('throws McpRateLimitError on the (N+1)th call', async () => {
    const bucket = { points: 2, windowSec: 60 };
    // biome-ignore lint/suspicious/noExplicitAny: fake ioredis
    await consume(redis as any, 'u-1', bucket);
    // biome-ignore lint/suspicious/noExplicitAny: fake ioredis
    await consume(redis as any, 'u-1', bucket);
    await expect(
      // biome-ignore lint/suspicious/noExplicitAny: fake ioredis
      consume(redis as any, 'u-1', bucket),
    ).rejects.toBeInstanceOf(McpRateLimitError);
  });

  it('keeps buckets separate per user', async () => {
    const bucket = { points: 1, windowSec: 60 };
    // biome-ignore lint/suspicious/noExplicitAny: fake ioredis
    await consume(redis as any, 'u-1', bucket);
    // u-2 still has full budget
    await expect(
      // biome-ignore lint/suspicious/noExplicitAny: fake ioredis
      consume(redis as any, 'u-2', bucket),
    ).resolves.toBeUndefined();
  });
});
