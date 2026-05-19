import { NextResponse, type NextRequest } from 'next/server';
import { buildContext, extractIp } from '@/server/http/context';
import { fromHttpError, json } from '@/server/http/response';
import { HttpError, UnauthorizedError } from '@/server/http/errors';
import { verifyCsrf } from '@/server/auth/csrf';
import { COOKIE_NAMES, accessCookie, csrfCookie, refreshCookie } from '@/server/auth/cookies';
import { refresh } from '@/server/services/auth.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  const ctx = buildContext({ ip: extractIp(req) });
  try {
    verifyCsrf(req);

    const refreshToken = req.cookies.get(COOKIE_NAMES.refresh)?.value;
    if (!refreshToken) throw new UnauthorizedError('refresh_missing');

    const result = await refresh(ctx, refreshToken);

    const res = json({ user: result.user });
    res.cookies.set(accessCookie(result.tokens.access));
    res.cookies.set(refreshCookie(result.tokens.refresh));
    res.cookies.set(csrfCookie(result.tokens.csrf));
    return res;
  } catch (e) {
    if (e instanceof HttpError) return fromHttpError(e);
    ctx.logger.error({ err: e }, 'refresh: unexpected error');
    return NextResponse.json({ error: { code: 'internal' } }, { status: 500 });
  }
}
