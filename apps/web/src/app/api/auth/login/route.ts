import { NextResponse, type NextRequest } from 'next/server';
import { ZodError } from 'zod';
import { loginInputSchema } from '@/server/http/schemas/auth';
import { buildContext, extractIp } from '@/server/http/context';
import { fromHttpError, json } from '@/server/http/response';
import { HttpError, UnauthorizedError, ValidationError } from '@/server/http/errors';
import {
  checkLoginRate,
  recordLoginFailure,
  resetLoginFailures,
} from '@/server/auth/rate-limit';
import { accessCookie, csrfCookie, refreshCookie } from '@/server/auth/cookies';
import { login } from '@/server/services/auth.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  const ctx = buildContext({ ip: extractIp(req) });
  try {
    const raw = await req.json().catch(() => {
      throw new ValidationError('invalid_json');
    });
    const input = loginInputSchema.parse(raw);

    await checkLoginRate(ctx.ip, input.email);

    try {
      const result = await login(ctx, input);
      await resetLoginFailures(input.email, ctx.ip);

      const res = json({ user: result.user });
      res.cookies.set(accessCookie(result.tokens.access));
      res.cookies.set(refreshCookie(result.tokens.refresh));
      res.cookies.set(csrfCookie(result.tokens.csrf));
      return res;
    } catch (e) {
      if (e instanceof UnauthorizedError && e.code === 'invalid_credentials') {
        await recordLoginFailure(input.email, ctx.ip);
      }
      throw e;
    }
  } catch (e) {
    if (e instanceof ZodError) return fromHttpError(new ValidationError(e.flatten()));
    if (e instanceof HttpError) return fromHttpError(e);
    ctx.logger.error({ err: e }, 'login: unexpected error');
    return NextResponse.json({ error: { code: 'internal' } }, { status: 500 });
  }
}
