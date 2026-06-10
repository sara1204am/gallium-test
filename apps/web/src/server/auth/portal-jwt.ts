// Portal JWT — separate token type for beneficiary portal sessions
// (`role: "portal"`). Signed with the same JWT_SECRET as the staff token,
// but the `aud` claim (`portal` vs `staff`) is used as the cross-token
// guard: middleware + withAuth/withPortalAuth reject the wrong audience so
// a portal cookie can never reach a staff route and vice versa.
import { SignJWT, jwtVerify, errors as joseErrors } from 'jose';
import { randomUUID } from 'node:crypto';
import { env } from '../env';
import { UnauthorizedError } from '../http/errors';

const secret = new TextEncoder().encode(env.JWT_SECRET);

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
