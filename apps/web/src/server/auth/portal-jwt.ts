// Portal JWT — separate token type for beneficiary portal sessions
// (`role: "portal"`). Signed with JWT_SECRET_PORTAL. The legacy JWT_SECRET
// is accepted as a dev fallback during the Tier 1 deprecation window
// (removed in Tier 2 / Q3 2026). The module-level guard below throws if
// neither is set.
//
// The `aud` claim (`portal` vs `staff`) is the cross-token guard:
// middleware + withAuth/withPortalAuth reject the wrong audience so a
// portal cookie can never reach a staff route and vice versa.
//
// ─── MIN-2 / Tier 2 ADR-lite: portal opaque refresh ──────────────────────
// Today the portal session has NO refresh token: the access JWT is the
// only credential, lives 8h (was 24h pre-MIN-2), and on expiry the user
// is forced back to /portal/login. The staff flow already has the full
// opaque-DB-backed refresh machinery (auth-refresh.service.ts, family
// rotation, reuse-detection, cascade revocation, session table mirror).
//
// Why portal doesn't reuse it yet:
//   1. `auth-refresh.service.ts` calls `recordSessionRefresh` with
//      `kind: 'STAFF'`, which keys the `session` table on `userId`.
//      Portal has no `userId` — its subject is a `beneficiaryId`.
//      The mapper needs a `kind: 'PORTAL'` branch that keys on
//      `beneficiaryId` instead.
//   2. Portal routes use `withPortalAuth` (reads `ga10_portal` cookie);
//      the staff refresh route `POST /api/auth/refresh` reads
//      `ga10_refresh`. A parallel `POST /api/portal/refresh` +
//      `ga10_portal_refresh` cookie is needed.
//   3. The portal client (`lib/auth/portal-client.ts` and the auth
//      fetch wrapper) needs a silent-refresh path mirroring the staff
//      one. Today it does NOT refresh — it just lets the access JWT
//      expire and re-prompts login.
//
// Plan for Tier 2:
//   a. Reuse `auth-refresh.service.ts` with `kind: 'PORTAL'` in
//      `recordSessionRefresh` (and matching repo changes so
//      `session.beneficiaryId` is set instead of `session.userId`).
//   b. Add `POST /api/portal/refresh` Route Handler that calls
//      `rotateRefreshToken` then re-mints the portal access token
//      (signPortalAccessToken) and sets the cookies.
//   c. Add `ga10_portal_refresh` cookie (opaque, `HttpOnly`,
//      `SameSite=Lax`, mirroring the staff cookie config).
//   d. Wire silent refresh in the portal client. The 8h access TTL
//      gives plenty of headroom for a 15-min access + 30-d refresh
//      pair once the rotation flow is in place.
//
// Until then, 8h is the best balance: short enough to shrink a
// stolen-cookie blast radius, long enough that active portal users
// rarely see a re-login prompt.
// ────────────────────────────────────────────────────────────────────────
import { SignJWT, jwtVerify, errors as joseErrors } from 'jose';
import { randomUUID } from 'node:crypto';
import { env } from '../env';
import { UnauthorizedError } from '../http/errors';

if (!env.JWT_SECRET_PORTAL && !env.JWT_SECRET) {
  throw new Error('JWT_SECRET_PORTAL or legacy JWT_SECRET required');
}

const secret = new TextEncoder().encode(env.JWT_SECRET_PORTAL ?? env.JWT_SECRET ?? '');

export const PORTAL_AUD = 'portal' as const;
export const STAFF_AUD = 'staff' as const;

export interface PortalAccessClaims {
  sub: string; // beneficiary.id (v2) — historically person_account.id (v1)
  beneficiaryId: string;
  email: string;
  role: 'portal';
  aud: typeof PORTAL_AUD;
  /**
   * Session watermark mirroring `beneficiary.sessionVersion`. Bumped on
   * password change/reset/"revoke other sessions"; `requirePortalAuth` rejects
   * a token whose `sessionVersion` is below the live value (v2). Legacy v1
   * tokens omit it and default to 0.
   */
  sessionVersion: number;
  /**
   * OTP verification timestamp (seconds since epoch). 0 = email-only session.
   * Legacy v1 magic-link/OTP flow only; v2 tokens never gate on this.
   */
  otpVerifiedAt: number;
  /**
   * AUTH-005: server-minted session identifier (the same shape as
   * `refresh_token.familyId` — 16 random bytes hex). Required to revoke
   * the matching row in the `session` table on logout. v1 tokens omit
   * it and default to ''; logout then becomes a no-op for those.
   */
  familyId: string;
  iat: number;
}

export type SignPortalAccessClaims = Omit<PortalAccessClaims, 'iat' | 'aud' | 'role'>;

export async function signPortalAccessToken(claims: SignPortalAccessClaims): Promise<string> {
  return new SignJWT({
    sub: claims.sub,
    beneficiaryId: claims.beneficiaryId,
    email: claims.email,
    role: 'portal',
    sessionVersion: claims.sessionVersion,
    otpVerifiedAt: claims.otpVerifiedAt,
    familyId: claims.familyId,
  })
    .setProtectedHeader({ alg: 'HS256' })
    .setAudience(PORTAL_AUD)
    .setJti(randomUUID())
    .setIssuedAt()
    .setExpirationTime(env.JWT_EXPIRES_IN)
    .sign(secret);
}

export async function verifyPortalAccessToken(token: string): Promise<PortalAccessClaims> {
  try {
    const { payload } = await jwtVerify(token, secret, {
      algorithms: ['HS256'],
      audience: PORTAL_AUD,
    });
    if (
      typeof payload.sub !== 'string' ||
      typeof payload.email !== 'string' ||
      typeof payload.beneficiaryId !== 'string' ||
      payload.role !== 'portal'
    ) {
      throw new UnauthorizedError('portal_token_invalid');
    }
    return {
      sub: payload.sub,
      beneficiaryId: payload.beneficiaryId,
      email: payload.email,
      role: 'portal',
      aud: PORTAL_AUD,
      sessionVersion:
        typeof payload.sessionVersion === 'number' ? payload.sessionVersion : 0,
      otpVerifiedAt:
        typeof payload.otpVerifiedAt === 'number' ? payload.otpVerifiedAt : 0,
      familyId: typeof payload.familyId === 'string' ? payload.familyId : '',
      iat: typeof payload.iat === 'number' ? payload.iat : 0,
    };
  } catch (e: unknown) {
    if (e instanceof joseErrors.JWTExpired) throw new UnauthorizedError('portal_token_expired');
    if (e instanceof joseErrors.JWTClaimValidationFailed) {
      throw new UnauthorizedError('portal_token_audience_mismatch');
    }
    if (e instanceof UnauthorizedError) throw e;
    throw new UnauthorizedError('portal_token_invalid');
  }
}
