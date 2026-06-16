import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { RateLimiterRedis } from 'rate-limiter-flexible';

// vi.hoisted makes the mock factory closures see this binding. `vi.mock`
// factories are hoisted to the top of the file, before any const/let, so the
// shared `mockConsume` reference must be hoisted too.
const { mockConsume } = vi.hoisted(() => ({ mockConsume: vi.fn() }));

// Mock redis module so importing rate-limit.ts (which builds buckets at
// module load time) does not try to open a real socket.
vi.mock('../../redis', () => ({ redis: {} }));

// Mock rate-limiter-flexible: every `new RateLimiterRedis(...)` returns a
// shared object with a `consume` method that individual tests can stub.
// `rate-limiter-flexible` throws a `RateLimiterRes` instance on window
// exhaustion; a Redis outage rejects with a generic Error instead.
vi.mock('rate-limiter-flexible', () => {
  return {
    RateLimiterRedis: vi.fn().mockImplementation(() => ({ consume: mockConsume })),
  };
});

import {
  recordLoginFailure,
} from '../rate-limit';

describe('recordLoginFailure — fail-closed on Redis outage (auth-critical buckets)', () => {
  beforeEach(() => {
    mockConsume.mockReset();
  });

  it('throws when the first auth-critical bucket rejects (fail-closed)', async () => {
    mockConsume.mockRejectedValueOnce(new Error('redis down'));
    await expect(recordLoginFailure('a@b.com', '1.2.3.4')).rejects.toThrow(/redis down/);
  });

  it('throws when the second auth-critical bucket rejects (fail-closed)', async () => {
    mockConsume.mockResolvedValueOnce(undefined);
    mockConsume.mockRejectedValueOnce(new Error('redis down 2'));
    await expect(recordLoginFailure('a@b.com', '1.2.3.4')).rejects.toThrow(/redis down 2/);
  });

  it('still records both buckets when both succeed (no behaviour change)', async () => {
    mockConsume.mockResolvedValue(undefined);
    await expect(recordLoginFailure('a@b.com', '1.2.3.4')).resolves.toBeUndefined();
    expect(mockConsume).toHaveBeenCalledTimes(2);
  });
});

describe('consumeAuthFailureBucket — fail-open on non-auth buckets', () => {
  // The fail-open path used by `recordLoginFailure` for non-auth buckets is
  // implemented as a dedicated helper. The helper is exported for testability
  // — production callers (today: `recordLoginFailure`) can iterate over a
  // list of buckets and rely on the helper to choose between fail-closed
  // (auth-critical) and fail-open (everything else).

  beforeEach(() => {
    mockConsume.mockReset();
  });

  it('throws when called with an auth-critical bucket name (fail-closed)', async () => {
    const { consumeAuthFailureBucket } = await import('../rate-limit');
    const fakeBucket = { consume: vi.fn().mockRejectedValue(new Error('redis down')) } as unknown as RateLimiterRedis;
    await expect(
      consumeAuthFailureBucket(fakeBucket, 'k', 'loginFailPerEmailIp'),
    ).rejects.toThrow(/redis down/);
  });

  it('swallows (fail-open) when called with a non-auth bucket name', async () => {
    const { consumeAuthFailureBucket } = await import('../rate-limit');
    const fakeBucket = { consume: vi.fn().mockRejectedValue(new Error('redis down')) } as unknown as RateLimiterRedis;
    await expect(
      consumeAuthFailureBucket(fakeBucket, 'k', 'someNonAuthBucket'),
    ).resolves.toBeUndefined();
  });

  it('resolves when the bucket succeeds regardless of name', async () => {
    const { consumeAuthFailureBucket } = await import('../rate-limit');
    const fakeBucket = { consume: vi.fn().mockResolvedValue(undefined) } as unknown as RateLimiterRedis;
    await expect(
      consumeAuthFailureBucket(fakeBucket, 'k', 'whatever'),
    ).resolves.toBeUndefined();
    expect(fakeBucket.consume).toHaveBeenCalledWith('k');
  });
});

describe('AUTH_BUCKETS membership', () => {
  it('classifies loginFailPerEmailIp as auth-critical', async () => {
    const { AUTH_BUCKETS } = await import('../rate-limit');
    expect(AUTH_BUCKETS.has('loginFailPerEmailIp')).toBe(true);
  });

  it('classifies loginFailPerEmailGlobal as auth-critical', async () => {
    const { AUTH_BUCKETS } = await import('../rate-limit');
    expect(AUTH_BUCKETS.has('loginFailPerEmailGlobal')).toBe(true);
  });

  it('does NOT classify loginPerIp as auth-critical (it is a rate-limit, not a lockout)', async () => {
    const { AUTH_BUCKETS } = await import('../rate-limit');
    expect(AUTH_BUCKETS.has('loginPerIp')).toBe(false);
  });
});
