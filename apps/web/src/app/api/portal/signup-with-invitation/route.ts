import { NextResponse, type NextRequest } from 'next/server';
import { ZodError } from 'zod';
import { portalSignupInvitedSchema } from '@ga10/shared';
import { buildContext, extractIp } from '@/server/http/context';
import { fromHttpError, json } from '@/server/http/response';
import { HttpError, ValidationError } from '@/server/http/errors';
import { checkPortalInvitedSignupRate } from '@/server/auth/rate-limit';
import { portalAccessCookie, portalCsrfCookie } from '@/server/auth/portal-cookies';
import { signupWithInvitation } from '@/server/services/portal-auth.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// Public — invited signup (spec §4.1). Consumes the one-time code, issues a
// session, and the client redirects to /portal/onboarding.
export async function POST(req: NextRequest) {
  const ctx = buildContext({ ip: extractIp(req) });
  try {
    const raw = await req.json().catch(() => {
      throw new ValidationError('invalid_json');
    });
    const input = portalSignupInvitedSchema.parse(raw);
    await checkPortalInvitedSignupRate(ctx.ip);
    const result = await signupWithInvitation(ctx, input, {
      userAgent: req.headers.get('user-agent') ?? '',
      ip: ctx.ip,
    });
    const res = json({ beneficiaryId: result.beneficiaryId, next: '/portal/onboarding' }, 201);
    res.cookies.set(portalAccessCookie(result.session.access));
    res.cookies.set(portalCsrfCookie(result.session.csrf));
    return res;
  } catch (e) {
    if (e instanceof ZodError) return fromHttpError(new ValidationError(e.flatten()));
    if (e instanceof HttpError) return fromHttpError(e);
    ctx.logger.error({ err: e }, 'portal/signup-with-invitation: unexpected error');
    return NextResponse.json({ error: { code: 'internal' } }, { status: 500 });
  }
}
