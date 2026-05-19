// JWT verification for the WS upgrade path. Mirrors apps/web/src/server/auth/jwt.ts
// but lives here so the worker has no dependency on the web app's module graph.
import { jwtVerify } from 'jose';
import { env } from '../env';

export interface WsClaims {
  sub: string;
  email: string;
  roles: string[];
  officeIds: string[];
}

const secret = new TextEncoder().encode(env.JWT_SECRET);

export async function verifyWsToken(token: string): Promise<WsClaims> {
  const { payload } = await jwtVerify(token, secret, { algorithms: ['HS256'] });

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
