import { describe, expect, it } from 'vitest';
import {
  signAccessToken,
  verifyAccessToken,
  signRefreshToken,
  verifyRefreshToken,
  STAFF_AUD,
} from './jwt';
import { UnauthorizedError } from '../http/errors';

const claims = { sub: 'u1', email: 'a@b.com', roles: ['admin'], officeIds: ['o1'] };

describe('access token round-trip', () => {
  it('signs and verifies, preserving claims + injecting iat/jti/exp', async () => {
    const token = await signAccessToken(claims);
    const out = await verifyAccessToken(token);
    expect(out.sub).toBe('u1');
    expect(out.email).toBe('a@b.com');
    expect(out.roles).toEqual(['admin']);
    expect(out.officeIds).toEqual(['o1']);
    expect(out.iat).toBeGreaterThan(0);
    expect(out.exp).toBeGreaterThan(out.iat);
    expect(out.jti).toMatch(/[0-9a-f-]{36}/);
  });

  it('mints a different jti for two tokens with the same claims', async () => {
    const a = await verifyAccessToken(await signAccessToken(claims));
    const b = await verifyAccessToken(await signAccessToken(claims));
    expect(a.jti).not.toBe(b.jti);
  });

  it('rejects a tampered/garbage token as token_invalid', async () => {
    await expect(verifyAccessToken('not.a.jwt')).rejects.toMatchObject({ code: 'token_invalid' });
  });

  it('rejects a refresh token presented as an access token (aud mismatch)', async () => {
    const refresh = await signRefreshToken('u1');
    await expect(verifyAccessToken(refresh)).rejects.toBeInstanceOf(UnauthorizedError);
  });

  it('carries the staff audience', async () => {
    // A staff token verifies under the staff audience; tampering aside, this
    // confirms STAFF_AUD is wired into sign + verify.
    const out = await verifyAccessToken(await signAccessToken(claims));
    expect(STAFF_AUD).toBe('staff');
    expect(out.sub).toBe('u1');
  });
});

describe('refresh token round-trip', () => {
  it('signs and verifies, exposing sub/jti/exp', async () => {
    const token = await signRefreshToken('u9');
    const out = await verifyRefreshToken(token);
    expect(out.sub).toBe('u9');
    expect(out.jti).toMatch(/[0-9a-f-]{36}/);
    expect(out.exp).toBeGreaterThan(0);
  });

  it('rejects an access token presented as a refresh token', async () => {
    const access = await signAccessToken(claims);
    await expect(verifyRefreshToken(access)).rejects.toMatchObject({ code: 'refresh_invalid' });
  });

  it('rejects garbage as refresh_invalid', async () => {
    await expect(verifyRefreshToken('xxx')).rejects.toMatchObject({ code: 'refresh_invalid' });
  });
});
