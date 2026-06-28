// SEC-02/SEC-03: the worker WS upgrade verifier must enforce the staff
// audience. While staff and portal share the legacy JWT_SECRET, a token signed
// with that same secret but carrying `aud: 'portal'` would otherwise open the
// staff WS channel. These tests pin that boundary.
//
// `../env` parses process.env eagerly at module load, so the secrets are set
// BEFORE the dynamic import of `verify-token`.
import { SignJWT } from 'jose';
import { beforeAll, describe, expect, it } from 'vitest';

const STAFF_SECRET = 'staff-secret-must-be-32-chars-or-longer-aaaa';

type VerifyWsToken = (token: string) => Promise<unknown>;
let verifyWsToken: VerifyWsToken;

async function signToken(opts: {
  audience: string;
  secret?: string;
}): Promise<string> {
  const key = new TextEncoder().encode(opts.secret ?? STAFF_SECRET);
  return new SignJWT({ email: 'a@example.com', roles: ['admin'], officeIds: ['office-1'] })
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject('u-1')
    .setAudience(opts.audience)
    .setIssuedAt()
    .setExpirationTime('5m')
    .sign(key);
}

beforeAll(async () => {
  process.env.JWT_SECRET_STAFF = STAFF_SECRET;
  // Legacy fallback present but distinct — proves the verifier prefers _STAFF.
  process.env.JWT_SECRET = 'legacy-shared-secret-32-chars-or-more-bbbb';
  // Minimal env so `../env` (parsed eagerly) validates.
  process.env.REDIS_URL ??= 'redis://localhost:6380';
  process.env.DATABASE_URL ??= 'postgresql://u:p@localhost:5433/db?schema=public';
  process.env.MINIO_ENDPOINT ??= 'http://localhost:9000';
  process.env.MINIO_ACCESS_KEY ??= 'key';
  process.env.MINIO_SECRET_KEY ??= 'secret';
  ({ verifyWsToken } = await import('./verify-token'));
});

describe('verifyWsToken — staff audience enforcement', () => {
  it('accepts a staff-secret token with aud:staff', async () => {
    const token = await signToken({ audience: 'staff' });
    const claims = (await verifyWsToken(token)) as { sub: string };
    expect(claims.sub).toBe('u-1');
  });

  it('rejects a token signed with the SAME secret but aud:portal (the SEC-02 regression)', async () => {
    const token = await signToken({ audience: 'portal' });
    await expect(verifyWsToken(token)).rejects.toThrow();
  });

  it('rejects a token signed with a wrong secret', async () => {
    const token = await signToken({ audience: 'staff', secret: 'a-completely-different-secret-32chars-xx' });
    await expect(verifyWsToken(token)).rejects.toThrow();
  });
});
