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

const secret = new TextEncoder().encode(env.JWT_SECRET);

export async function verifyWsToken(token: string): Promise<WsClaims> {
  let payload: import('jose').JWTPayload;
  try {
    ({ payload } = await jwtVerify(token, secret, { algorithms: ['HS256'] }));
  } catch (e: unknown) {
    const reason =
      e instanceof joseErrors.JWTExpired
        ? 'expired'
        : e instanceof joseErrors.JWTClaimValidationFailed
          ? e.claim === 'aud'
            ? 'audience_mismatch'
            : `claim_invalid:${e.claim}`
          : 'invalid';
    logger.warn({ reason }, 'ws: token rejected');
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
