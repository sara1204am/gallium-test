// JWT revocation — the logout / token kill-switch.
//
// jose HS256 tokens are stateless: a valid signature only proves the token was
// once issued by us, not that it is still valid. Without a revocation list,
// "logout" only clears cookies — an exfiltrated access token stays usable for
// its full lifetime (up to 1d), and a refresh token up to 7d.
//
// Every token carries a random `jti`. On logout (and on refresh-token
// rotation) we record that `jti` in Redis until the token's natural expiry,
// and `requireAuth` rejects any token whose `jti` is listed. The Redis key
// self-expires at `exp` — a revoked entry is only useful while the token would
// otherwise still verify, so the set stays bounded.
import type IORedis from 'ioredis';

const KEY_PREFIX = 'revoked:jti:';

/**
 * Mark a token's `jti` as revoked until `expSec` (the token's own `exp`,
 * seconds since epoch). Throws if Redis did not acknowledge the write with
 * `"OK"` — a caller that swallows the error has effectively "logged out" the
 * user without revoking the token, which is a security regression. If `expSec`
 * is already in the past we still write a 1-second entry: revoking an
 * expired token is a cheap idempotent no-op and avoids a special case in
 * callers.
 */
export async function revokeJti(redis: IORedis, jti: string, expSec: number): Promise<void> {
  const ttl = Math.max(1, Math.ceil(expSec - Date.now() / 1000));
  const result = await redis.set(`${KEY_PREFIX}${jti}`, '1', 'EX', ttl);
  if (result !== 'OK') {
    throw new Error(`Failed to revoke JTI ${jti}: redis returned ${result}`);
  }
}

/** True when the given `jti` has been revoked and the token must be rejected. */
export async function isJtiRevoked(redis: IORedis, jti: string): Promise<boolean> {
  if (!jti) return false;
  return (await redis.exists(`${KEY_PREFIX}${jti}`)) === 1;
}
