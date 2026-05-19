import { beforeEach, describe, expect, it, vi } from 'vitest';

// Mock rate-limiter-flexible at the module level so no Redis connection is
// attempted. `RateLimiterRes` is the rejection shape the real library uses
// when the window is exhausted — `consumeRateLimit` distinguishes it from a
// generic store error, so the mock must expose a matching class.
const mockConsume = vi.fn();
vi.mock('rate-limiter-flexible', () => {
  class RateLimiterRes {
    msBeforeNext = 0;
    remainingPoints = 0;
    consumedPoints = 0;
    isFirstInDuration = false;
  }
  return {
    RateLimiterRedis: vi.fn().mockImplementation(() => ({ consume: mockConsume })),
    RateLimiterMemory: vi.fn().mockImplementation(() => ({ consume: mockConsume })),
    RateLimiterRes,
  };
});

import { RateLimiterRes } from 'rate-limiter-flexible';
import { consumeRateLimit } from './rate-limit';
import { TooManyRequestsError } from './errors';

const fakeRedis = {} as never;
const opts = { name: 'test-limiter', points: 5, duration: 60 };

beforeEach(() => {
  mockConsume.mockReset();
});

describe('consumeRateLimit', () => {
  it('resolves without error when points are available', async () => {
    mockConsume.mockResolvedValue(undefined);
    await expect(consumeRateLimit(fakeRedis, opts, 'user-1')).resolves.toBeUndefined();
  });

  it('throws TooManyRequestsError when the window is exhausted (RateLimiterRes)', async () => {
    mockConsume.mockRejectedValue(new RateLimiterRes());
    const err = await consumeRateLimit(fakeRedis, opts, 'user-1').catch((e: unknown) => e);
    expect(err).toBeInstanceOf(TooManyRequestsError);
    expect((err as TooManyRequestsError).status).toBe(429);
    expect((err as TooManyRequestsError).code).toBe(`too_many_requests_${opts.name}`);
  });

  it('TooManyRequestsError carries the limiter name as resource', async () => {
    mockConsume.mockRejectedValue(new RateLimiterRes());
    const err = await consumeRateLimit(fakeRedis, { name: 'report-exec', points: 10, duration: 60 }, 'u1')
      .catch((e: unknown) => e);
    expect(err).toBeInstanceOf(TooManyRequestsError);
    expect((err as TooManyRequestsError).code).toBe('too_many_requests_report-exec');
  });

  it('fails open (no throw) when the limiter store errors — not a spurious 429', async () => {
    // A Redis outage rejects `consume()` with a generic Error, not a
    // RateLimiterRes. That must NOT be surfaced to the caller as "too many
    // requests" — otherwise a Redis blip locks every user out of login.
    mockConsume.mockRejectedValue(new Error('Redis connection lost'));
    await expect(consumeRateLimit(fakeRedis, opts, 'user-1')).resolves.toBeUndefined();
  });
});
