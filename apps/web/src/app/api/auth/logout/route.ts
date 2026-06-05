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
    // after logout. Best-effort — a malformed/expired token has nothing to
    // revoke and must not block clearing the cookies.
    const accessToken = req.cookies.get(COOKIE_NAMES.access)?.value;
    if (accessToken) {
      try {
        const c = await verifyAccessToken(accessToken);
        await revokeJti(redis, c.jti, c.exp);
      } catch {
        /* token already invalid — nothing to revoke */
      }
    }
    // Sync v2 (F4): the refresh cookie now carries an opaque DB-backed token.
    // Revoke it (reason=logout) so it cannot be rotated after logout.
    const refreshToken = req.cookies.get(COOKIE_NAMES.refresh)?.value;
    if (refreshToken) {
      try {
        await revokeRefreshToken(prisma, refreshToken, 'logout');
      } catch {
        /* token already revoked / unknown — nothing to revoke */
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
