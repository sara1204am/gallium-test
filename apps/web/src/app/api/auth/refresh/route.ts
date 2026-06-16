// POST /api/auth/refresh — Sync v2 (F4, AUTH-003) silent-refresh endpoint.
//
// Rotates the opaque, DB-backed refresh token (AUTH-002) and mints a fresh
// 15-min access JWT. On any sign of reuse/compromise the whole token family is
// revoked server-side and the refresh cookie is cleared so the client falls
// through to `session_expired`.
//
// CSRF: this route deliberately does NOT require the double-submit header. It
// is reached by the silent-refresh interceptor (lib/auth/refresh-client.ts)
// which has no CSRF token to echo when the access JWT has already expired. The
// control here is the httpOnly opaque refresh cookie (unreadable by JS) +
// SameSite=Lax (a cross-site form/img POST cannot carry it on a top-level
// navigation) + single-use rotation with family revocation. Documented in
// 15-RUNBOOK §CSRF.
import { NextResponse, type NextRequest } from 'next/server';
import { buildContext, extractIp } from '@/server/http/context';
import { fromHttpError, json } from '@/server/http/response';
import { HttpError, UnauthorizedError } from '@/server/http/errors';
import {
  COOKIE_NAMES,
  accessCookie,
  clearCookie,
  csrfCookie,
  opaqueRefreshCookie,
} from '@/server/auth/cookies';
import {
  CompromiseDetectedError,
  rotateRefreshToken,
} from '@/server/services/auth-refresh.service';
import { issueAccessForUser } from '@/server/services/auth.service';
import { consumeRateLimit } from '@/server/http/rate-limit';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  const ctx = buildContext({ ip: extractIp(req) });
  try {
    // Modest per-IP limit — a healthy client refreshes a few times an hour.
    await consumeRateLimit(ctx.redis, { name: 'refresh', points: 30, duration: 60 }, ctx.ip);

    const old = req.cookies.get(COOKIE_NAMES.refresh)?.value;
    if (!old) throw new UnauthorizedError('refresh_missing');

    const rotated = await rotateRefreshToken(ctx.prisma, old, {
      userAgent: req.headers.get('user-agent') ?? '',
      ip: ctx.ip,
    });

    const { user, access, csrf } = await issueAccessForUser(ctx, rotated.userId);

    const res = json({ user });
    res.cookies.set(accessCookie(access));
    res.cookies.set(opaqueRefreshCookie(rotated.token, rotated.expiresAt));
    res.cookies.set(csrfCookie(csrf));
    return res;
  } catch (e) {
    // ANY 401 from /api/auth/refresh means the session is dead from the
    // server's point of view. We must clear every auth cookie so the
    // browser doesn't keep presenting the now-invalid access/refresh
    // tokens on subsequent requests. Without this, a user who was
    // auto-logged-out would still see the "you're already signed in" card
    // on /login because /api/auth/me would succeed with the still-valid
    // access token.
    if (e instanceof HttpError) {
      const res = fromHttpError(e);
      clearAuthCookies(res);
      return res;
    }
    if (e instanceof CompromiseDetectedError) {
      const res = NextResponse.json(
        { error: { code: 'refresh_compromised' } },
        { status: 401 },
      );
      clearAuthCookies(res);
      return res;
    }
    ctx.logger.error({ err: e }, 'refresh: unexpected error');
    return NextResponse.json({ error: { code: 'internal' } }, { status: 500 });
  }
}

/**
 * Wipe the staff auth cookie trio on a refresh failure so the next page
 * load (e.g. /login) sees an unauthenticated browser. Safe to call on a
 * response that may or may not already set some of them — `Set-Cookie` with
 * `expires=0` is idempotent.
 */
function clearAuthCookies(res: NextResponse): void {
  res.cookies.set(clearCookie(COOKIE_NAMES.access, '/'));
  res.cookies.set(clearCookie(COOKIE_NAMES.refresh, '/api/auth'));
  res.cookies.set(clearCookie(COOKIE_NAMES.csrf, '/'));
}
