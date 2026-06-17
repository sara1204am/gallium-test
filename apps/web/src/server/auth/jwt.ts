// JWT sign + verify via jose (HS256). Access token carries identity + roles +
// office scope; refresh token is minimal (sub only).
//
// IMP-3: signed with JWT_SECRET_STAFF. The legacy JWT_SECRET is accepted as a
// dev fallback during the Tier 1 deprecation window (removed in Tier 2 / Q3
// 2026). The module-level guard below throws if neither is set — caught at
// import time by the Next.js boot, the worker, vitest, and any CLI script.
//
// Staff tokens carry `aud: "staff"`; the parallel portal token (see
// `portal-jwt.ts`) carries `aud: "portal"`. The `aud` check is the
// cross-token guard: a portal cookie cannot pass staff routes and vice
// versa even though both tokens may share the legacy JWT_SECRET in dev.
import { SignJWT, jwtVerify, errors as joseErrors } from 'jose';
import { randomUUID } from 'node:crypto';
import { env } from '../env';
import { UnauthorizedError } from '../http/errors';
import { logger } from '../logger';

if (!env.JWT_SECRET_STAFF && !env.JWT_SECRET) {
  throw new Error('JWT_SECRET_STAFF or legacy JWT_SECRET required');
}

const secret = new TextEncoder().encode(env.JWT_SECRET_STAFF ?? env.JWT_SECRET ?? '');

export const STAFF_AUD = 'staff' as const;

// Claims as returned by `verifyAccessToken` — `iat` is always populated
// because jose injects it during sign. Callers (the freshness check in
// `withAuth`) rely on this being non-zero.
export interface AccessClaims {
  sub: string;
  email: string;
  roles: string[];
  officeIds: string[];
  /** Issued-at (seconds since epoch). Set by jose at sign time. */
  iat: number;
  /** Token id — random per token. Used for revocation (logout / kill-switch). */
  jti: string;
  /** Expiry (seconds since epoch). Set by jose at sign time. */
  exp: number;
}

// Subset accepted by `signAccessToken` — `iat`, `jti` and `exp` are injected
// automatically by jose at sign time.
export type SignAccessClaims = Omit<AccessClaims, 'iat' | 'jti' | 'exp'>;

export interface RefreshClaims {
  sub: string;
  typ: 'refresh';
}

// `jti` (random UUID) is added per token so two tokens issued in the same
// second for the same claim set still differ — required so refresh actually
// rotates the access token, and so future replay-prevention can de-dupe by
// `jti`.
export async function signAccessToken(claims: SignAccessClaims): Promise<string> {
  return new SignJWT({ ...claims })
    .setProtectedHeader({ alg: 'HS256' })
    .setAudience(STAFF_AUD)
    .setJti(randomUUID())
    .setIssuedAt()
    // Sync v2 (F4): access tokens are short-lived (15 min default,
    // ACCESS_TOKEN_TTL_SEC) and silently rotated via the opaque DB-backed
    // refresh token. `JWT_EXPIRES_IN` is retained only for the legacy
    // single-cookie flow / portal tokens.
    .setExpirationTime(`${env.ACCESS_TOKEN_TTL_SEC}s`)
    .sign(secret);
}

export async function signRefreshToken(sub: string): Promise<string> {
  return new SignJWT({ typ: 'refresh' })
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(sub)
    .setJti(randomUUID())
    .setIssuedAt()
    .setExpirationTime(env.JWT_REFRESH_EXPIRES_IN)
    .sign(secret);
}

export async function verifyAccessToken(token: string): Promise<AccessClaims> {
  try {
    const { payload } = await jwtVerify(token, secret, {
      algorithms: ['HS256'],
      audience: STAFF_AUD,
    });
    if (typeof payload.sub !== 'string' || typeof payload.email !== 'string') {
      throw new UnauthorizedError('token_invalid');
    }
    return {
      sub: payload.sub,
      email: payload.email,
      roles: Array.isArray(payload.roles) ? (payload.roles as string[]) : [],
      officeIds: Array.isArray(payload.officeIds) ? (payload.officeIds as string[]) : [],
      iat: typeof payload.iat === 'number' ? payload.iat : 0,
      jti: typeof payload.jti === 'string' ? payload.jti : '',
      exp: typeof payload.exp === 'number' ? payload.exp : 0,
    };
  } catch (e: unknown) {
    const code =
      e instanceof joseErrors.JWTExpired
        ? 'token_expired'
        : e instanceof joseErrors.JWTClaimValidationFailed
          ? e.claim === 'aud'
            ? 'token_audience_mismatch'
            : 'token_claim_invalid'
          : e instanceof UnauthorizedError
            ? e.code
            : 'token_invalid';
    logger.warn({ code }, 'verifyAccessToken: rejected');
    if (e instanceof joseErrors.JWTExpired) throw new UnauthorizedError('token_expired');
    if (e instanceof joseErrors.JWTClaimValidationFailed) {
      // `aud` mismatch — a portal token (or a future audience) hitting a staff route.
      throw new UnauthorizedError('token_audience_mismatch');
    }
    if (e instanceof UnauthorizedError) throw e;
    throw new UnauthorizedError('token_invalid');
  }
}

export async function verifyRefreshToken(
  token: string,
): Promise<{ sub: string; jti: string; exp: number }> {
  try {
    const { payload } = await jwtVerify(token, secret, { algorithms: ['HS256'] });
    if (typeof payload.sub !== 'string' || payload.typ !== 'refresh') {
      throw new UnauthorizedError('refresh_invalid');
    }
    return {
      sub: payload.sub,
      jti: typeof payload.jti === 'string' ? payload.jti : '',
      exp: typeof payload.exp === 'number' ? payload.exp : 0,
    };
  } catch (e: unknown) {
    if (e instanceof joseErrors.JWTExpired) throw new UnauthorizedError('refresh_expired');
    if (e instanceof UnauthorizedError) throw e;
    throw new UnauthorizedError('refresh_invalid');
  }
}
