import { NextResponse, type NextRequest } from 'next/server';
import { ZodError } from 'zod';
import { signupInputSchema } from '@/server/http/schemas/auth';
import { buildContext, extractIp } from '@/server/http/context';
import { fromHttpError, json } from '@/server/http/response';
import { HttpError, ValidationError } from '@/server/http/errors';
import { checkSignupRate } from '@/server/auth/rate-limit';
import { accessCookie, csrfCookie, refreshCookie } from '@/server/auth/cookies';
import { signup } from '@/server/services/auth.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  const ctx = buildContext({ ip: extractIp(req) });
  try {
    const raw = await req.json().catch(() => { throw new ValidationError('invalid_json'); });
    const input = signupInputSchema.parse(raw);

    await checkSignupRate(ctx.ip);

    const result = await signup(ctx, input);

    const res = json({ user: result.user }, 201);
    res.cookies.set(accessCookie(result.tokens.access));
    res.cookies.set(refreshCookie(result.tokens.refresh));
    res.cookies.set(csrfCookie(result.tokens.csrf));
    return res;
  } catch (e) {
    if (e instanceof ZodError) return fromHttpError(new ValidationError(e.flatten()));
    if (e instanceof HttpError) return fromHttpError(e);
    ctx.logger.error({ err: e }, 'signup: unexpected error');
    return NextResponse.json({ error: { code: 'internal' } }, { status: 500 });
  }
}
