import { NextResponse, type NextRequest } from 'next/server';
import { buildContext, extractIp } from '@/server/http/context';
import { fromHttpError, json } from '@/server/http/response';
import { HttpError, UnauthorizedError } from '@/server/http/errors';
import { COOKIE_NAMES } from '@/server/auth/cookies';
import { verifyAccessToken } from '@/server/auth/jwt';
import { isJtiRevoked } from '@/server/auth/revocation';
import { redis } from '@/server/redis';
import { me } from '@/server/services/auth.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const ctx = buildContext({ ip: extractIp(req) });
  try {
    const token = req.cookies.get(COOKIE_NAMES.access)?.value;
    if (!token) throw new UnauthorizedError('token_missing');
    const claims = await verifyAccessToken(token);
    if (await isJtiRevoked(redis, claims.jti)) throw new UnauthorizedError('token_revoked');

    const user = await me(ctx, claims.sub);
    return json({ user });
  } catch (e) {
    if (e instanceof HttpError) return fromHttpError(e);
    ctx.logger.error({ err: e }, 'me: unexpected error');
    return NextResponse.json({ error: { code: 'internal' } }, { status: 500 });
  }
}
