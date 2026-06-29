// JWT verification for the WS upgrade path. Mirrors apps/web/src/server/auth/jwt.ts
// but lives here so the worker has no dependency on the web app's module graph.
import { errors as joseErrors, jwtVerify } from 'jose';
import { env } from '../env';
import { logger } from '../logger';

export interface WsClaims {
  sub: string;
  email: string;
  roles: string[];
  officeIds: string[];
}

// SEC-02/SEC-03: verify against the STAFF secret (falling back to the legacy
// shared JWT_SECRET) and enforce the staff audience, so a portal-audience token
// signed with the same shared secret can no longer open the staff WS channel.
const secret = new TextEncoder().encode(env.JWT_SECRET_STAFF ?? env.JWT_SECRET);

export async function verifyWsToken(token: string): Promise<WsClaims> {
  let payload: import('jose').JWTPayload;
  try {
    ({ payload } = await jwtVerify(token, secret, { algorithms: ['HS256'], audience: 'staff' }));
  } catch (e: unknown) {
    const reason =
      e instanceof joseErrors.JWTExpired
        ? 'expired'
        : e instanceof joseErrors.JWTClaimValidationFailed
          ? e.claim === 'aud'
            ? 'audience_mismatch'
            : `claim_invalid:${e.claim}`
          : 'invalid';
    // 'expired' is the normal end-of-session path: the browser keeps the
    // cookie and the WS reconnect timer fires for a few seconds after the
    // dashboard unmounts, so the worker sees the expired token repeatedly
    // even though the user is no longer on a protected page. Demoted to
    // debug so it doesn't flood the terminal — set LOG_LEVEL=debug in
    // .env if you want to see it. Anything else (invalid signature, wrong
    // audience, malformed claim) stays at warn.
    if (reason === 'expired') {
      logger.debug({ reason }, 'ws: token rejected');
    } else {
      logger.warn({ reason }, 'ws: token rejected');
    }
    throw e;
  }

  if (
    typeof payload.sub !== 'string' ||
    typeof payload.email !== 'string' ||
    !Array.isArray(payload.roles) ||
    !Array.isArray(payload.officeIds)
  ) {
    throw new Error('invalid_token_shape');
  }

  return {
    sub: payload.sub,
    email: payload.email as string,
    roles: payload.roles as string[],
    officeIds: payload.officeIds as string[],
  };
}
