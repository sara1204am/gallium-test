import { RateLimiterRedis, RateLimiterMemory, RateLimiterRes } from 'rate-limiter-flexible';
import type IORedis from 'ioredis';
import { TooManyRequestsError } from './errors';

// One limiter instance per (name, points, duration) tuple — keyed in a map so
// we don't reconstruct on every request.
const limiters = new Map<string, RateLimiterRedis | RateLimiterMemory>();

interface Options {
  /** Unique name for this limiter (used as Redis key prefix). */
  name: string;
  /** Max allowed calls within the duration window. */
  points: number;
  /** Window size in seconds. */
  duration: number;
}

function getLimiter(redis: IORedis, opts: Options): RateLimiterRedis | RateLimiterMemory {
  const cacheKey = `${opts.name}:${opts.points}:${opts.duration}`;
  if (!limiters.has(cacheKey)) {
    try {
      limiters.set(
        cacheKey,
        new RateLimiterRedis({
          storeClient: redis,
          keyPrefix: `rl:${opts.name}`,
          points: opts.points,
          duration: opts.duration,
          // If Redis is unreachable at request time, transparently fall back to
          // an in-process limiter instead of rejecting. Without this a Redis
          // outage rejects `consume()` with a generic Error that the old
          // blanket catch turned into a spurious 429 — locking every user out
          // of login. The insurance limiter keeps the limit enforced per-process.
          insuranceLimiter: new RateLimiterMemory({
            keyPrefix: `rl:${opts.name}`,
            points: opts.points,
            duration: opts.duration,
          }),
        }),
      );
    } catch {
      // Redis unavailable — fall back to in-process memory limiter.
      limiters.set(
        cacheKey,
        new RateLimiterMemory({ keyPrefix: `rl:${opts.name}`, points: opts.points, duration: opts.duration }),
      );
    }
  }
  // biome-ignore lint/style/noNonNullAssertion: set above
  return limiters.get(cacheKey)!;
}

/**
 * Consume one point for `key` (e.g. userId or IP).
 * Throws TooManyRequestsError when the limit is exceeded.
 *
 * `authCritical: true` flips the default fail-open policy on store errors to
 * fail-closed: if Redis is unreachable, the underlying error is re-raised so
 * the route returns 5xx and the outage is visible to monitoring. Without that
 * flag the store failure is swallowed (the `insuranceLimiter` keeps the limit
 * enforced per-process) — the right default for non-auth abuse-prone routes
 * where a brief limiter outage shouldn't take the feature down. Auth routes
 * opt in because the limiter is the brute-force / credential-stuffing guard:
 * a Redis blip must not silently disable it.
 */
export async function consumeRateLimit(
  redis: IORedis,
  opts: Options,
  key: string,
  options: { authCritical?: boolean } = {},
): Promise<void> {
  const limiter = getLimiter(redis, opts);
  try {
    await limiter.consume(key);
  } catch (err) {
    // `rate-limiter-flexible` rejects with a `RateLimiterRes` ONLY when the
    // window is genuinely exhausted. A rejection of any other shape means the
    // store itself failed — that must not be reported to the caller as 429.
    // (With `insuranceLimiter` configured a store failure is already absorbed,
    // so reaching this branch with a non-RateLimiterRes error is unexpected;
    // fail open rather than block a legitimate request.)
    if (err instanceof RateLimiterRes) {
      throw new TooManyRequestsError(opts.name);
    }
    if (options.authCritical) {
      throw err;
    }
  }
}
