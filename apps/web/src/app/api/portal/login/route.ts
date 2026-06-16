import { NextResponse, type NextRequest } from 'next/server';
import { ZodError } from 'zod';
import { portalLoginSchema } from '@ga10/shared';
import { buildContext, extractIp } from '@/server/http/context';
import { fromHttpError, json } from '@/server/http/response';
import { HttpError, ValidationError } from '@/server/http/errors';
import { checkPortalLoginRate } from '@/server/auth/rate-limit';
import { portalAccessCookie, portalCsrfCookie } from '@/server/auth/portal-cookies';
import { login } from '@/server/services/portal-auth.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// Public — username/email + password login (spec §4.3). 10/15min per IP+username.
export async function POST(req: NextRequest) {
  const ctx = buildContext({ ip: extractIp(req) });
  try {
    const raw = await req.json().catch(() => {
      throw new ValidationError('invalid_json');
    });
    const input = portalLoginSchema.parse(raw);
    await checkPortalLoginRate(ctx.ip, input.usernameOrEmail);
    const result = await login(ctx, input, {
      userAgent: req.headers.get('user-agent') ?? '',
      ip: ctx.ip,
    });
    const next = result.onboardingCompleted ? '/portal' : '/portal/onboarding';
    const res = json({ beneficiaryId: result.beneficiaryId, next });
    res.cookies.set(portalAccessCookie(result.session.access));
    res.cookies.set(portalCsrfCookie(result.session.csrf));
    return res;
  } catch (e) {
    if (e instanceof ZodError) return fromHttpError(new ValidationError(e.flatten()));
    if (e instanceof HttpError) return fromHttpError(e);
    ctx.logger.error({ err: e }, 'portal/login: unexpected error');
    return NextResponse.json({ error: { code: 'internal' } }, { status: 500 });
  }
}
