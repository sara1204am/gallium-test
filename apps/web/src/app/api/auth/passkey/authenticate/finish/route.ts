import { NextResponse, type NextRequest } from 'next/server';
import { ZodError } from 'zod';
import { buildContext, extractIp } from '@/server/http/context';
import { fromHttpError, json } from '@/server/http/response';
import {
  HttpError,
  UnauthorizedError,
  ValidationError,
} from '@/server/http/errors';
import {
  checkLoginRate,
  recordLoginFailure,
  resetLoginFailures,
} from '@/server/auth/rate-limit';
import {
  accessCookie,
  csrfCookie,
  refreshCookie,
} from '@/server/auth/cookies';
import { passkeyAuthenticateFinishSchema } from '@/server/http/schemas/passkey';
import { finishAuthenticationForEmail } from '@/server/services/passkey.service';
import type { AuthenticationResponseJSON } from '@simplewebauthn/types';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  const ctx = buildContext({ ip: extractIp(req) });
  try {
    const raw = await req.json().catch(() => {
      throw new ValidationError('invalid_json');
    });
    const input = passkeyAuthenticateFinishSchema.parse(raw);

    await checkLoginRate(ctx.ip, input.email);

    try {
      const result = await finishAuthenticationForEmail(
        ctx,
        input.email,
        input.response as unknown as AuthenticationResponseJSON,
      );
      await resetLoginFailures(input.email, ctx.ip);

      const res = json({ user: result.user });
      res.cookies.set(accessCookie(result.tokens.access));
      res.cookies.set(refreshCookie(result.tokens.refresh));
      res.cookies.set(csrfCookie(result.tokens.csrf));
      return res;
    } catch (e) {
      if (e instanceof UnauthorizedError) await recordLoginFailure(input.email, ctx.ip);
      throw e;
    }
  } catch (e) {
    if (e instanceof ZodError) return fromHttpError(new ValidationError(e.flatten()));
    if (e instanceof HttpError) return fromHttpError(e);
    ctx.logger.error({ err: e }, 'passkey/authenticate/finish: unexpected error');
    return NextResponse.json({ error: { code: 'internal' } }, { status: 500 });
  }
}
