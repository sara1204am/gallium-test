import { NextResponse, type NextRequest } from 'next/server';
import { buildContext, extractIp } from '@/server/http/context';
import { fromHttpError } from '@/server/http/response';
import { HttpError } from '@/server/http/errors';
import { COOKIE_NAMES, clearCookie } from '@/server/auth/cookies';
import { verifyAccessToken } from '@/server/auth/jwt';
import { revokeJti } from '@/server/auth/revocation';
import { revokeRefreshToken } from '@/server/services/auth-refresh.service';
import { prisma } from '@/server/prisma';
import { redis } from '@/server/redis';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  const ctx = buildContext({ ip: extractIp(req) });
  try {
    // CSRF (Sync v2, REQ-AUTH-4 / 02-ARCHITECTURE): logout is csrf:false. A
    // forced cross-site logout is low-impact and SameSite=Lax already blocks
    // the auth cookie from a cross-site POST, so the double-submit token is not
    // required here.

    // Revoke the presented tokens so an exfiltrated copy cannot be replayed
    // after logout. Verifying a malformed/expired access token is a no-op
    // (nothing to revoke), but a Redis write failure MUST surface as 503:
    // silently clearing the cookies while the token is still valid would
    // downgrade "logout" to "delete local session" — the exfiltrated copy
    // would keep working for the rest of its TTL.
    const accessToken = req.cookies.get(COOKIE_NAMES.access)?.value;
    if (accessToken) {
      const c = await verifyAccessToken(accessToken).catch(() => null);
      if (c) {
        try {
          await revokeJti(redis, c.jti, c.exp);
        } catch (e) {
          ctx.logger.error({ err: e }, 'logout: failed to revoke access JTI');
          return NextResponse.json(
            { error: { code: 'revocation_failed' } },
            { status: 503 },
          );
        }
      }
    }
    // Sync v2 (F4): the refresh cookie now carries an opaque DB-backed token.
    // Revoke it (reason=logout) so it cannot be rotated after logout. Same
    // fail-loud policy as above — a DB write failure means the refresh token
    // stays usable, so we must not return success or clear the cookie.
    const refreshToken = req.cookies.get(COOKIE_NAMES.refresh)?.value;
    if (refreshToken) {
      try {
        await revokeRefreshToken(prisma, refreshToken, 'logout');
      } catch (e) {
        ctx.logger.error({ err: e }, 'logout: failed to revoke refresh token');
        return NextResponse.json(
          { error: { code: 'revocation_failed' } },
          { status: 503 },
        );
      }
    }

    // 204 No Content — the client clears local session state; the body is empty.
    const res = new NextResponse(null, { status: 204 });
    res.cookies.set(clearCookie(COOKIE_NAMES.access, '/'));
    res.cookies.set(clearCookie(COOKIE_NAMES.refresh, '/api/auth'));
    res.cookies.set(clearCookie(COOKIE_NAMES.csrf, '/'));
    return res;
  } catch (e) {
    if (e instanceof HttpError) return fromHttpError(e);
    ctx.logger.error({ err: e }, 'logout: unexpected error');
    return NextResponse.json({ error: { code: 'internal' } }, { status: 500 });
  }
}
