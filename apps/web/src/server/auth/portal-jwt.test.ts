// Cross-token guard tests — the core security invariant for the portal:
// a staff JWT must NOT verify with `aud: portal`, and a portal JWT must
// NOT verify with `aud: staff`. The audience claim is the boundary
// between the two namespaces; if it ever leaks, portal users could reach
// staff routes (and vice-versa) since both tokens share JWT_SECRET.
import { beforeAll, describe, expect, it } from 'vitest';
import { signAccessToken, verifyAccessToken } from './jwt';
import { signPortalAccessToken, verifyPortalAccessToken } from './portal-jwt';
import { UnauthorizedError } from '../http/errors';

beforeAll(() => {
  process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret-must-be-32-chars-or-longer-aaa';
});

describe('cross-token guard', () => {
  it('staff JWT verifies on the staff verifier', async () => {
    const token = await signAccessToken({
      sub: 'u-1',
      email: 'a@example.com',
      roles: ['admin'],
      officeIds: ['office-1'],
    });
    const claims = await verifyAccessToken(token);
    expect(claims.sub).toBe('u-1');
  });

  it('staff JWT is rejected by the portal verifier (audience mismatch)', async () => {
    const token = await signAccessToken({
      sub: 'u-1',
      email: 'a@example.com',
      roles: ['admin'],
      officeIds: ['office-1'],
    });
    await expect(verifyPortalAccessToken(token)).rejects.toBeInstanceOf(UnauthorizedError);
  });

  it('portal JWT verifies on the portal verifier', async () => {
    const token = await signPortalAccessToken({
      sub: 'pa-1',
      beneficiaryId: 'b-1',
      email: 'a@example.com',
      sessionVersion: 0,
      otpVerifiedAt: 0,
      familyId: 'fam-1',
    });
    const claims = await verifyPortalAccessToken(token);
    expect(claims.sub).toBe('pa-1');
    expect(claims.beneficiaryId).toBe('b-1');
    expect(claims.role).toBe('portal');
    expect(claims.familyId).toBe('fam-1');
  });

  it('portal JWT is rejected by the staff verifier (audience mismatch)', async () => {
    const token = await signPortalAccessToken({
      sub: 'pa-1',
      beneficiaryId: 'b-1',
      email: 'a@example.com',
      sessionVersion: 0,
      otpVerifiedAt: 0,
      familyId: 'fam-1',
    });
    await expect(verifyAccessToken(token)).rejects.toBeInstanceOf(UnauthorizedError);
  });

  it('portal verifier carries the sessionVersion claim back out', async () => {
    const token = await signPortalAccessToken({
      sub: 'pa-1',
      beneficiaryId: 'b-1',
      email: 'a@example.com',
      sessionVersion: 3,
      otpVerifiedAt: 0,
      familyId: 'fam-1',
    });
    const claims = await verifyPortalAccessToken(token);
    expect(claims.sessionVersion).toBe(3);
  });
});
