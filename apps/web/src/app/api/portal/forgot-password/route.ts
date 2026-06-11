import { NextResponse, type NextRequest } from 'next/server';
import { ZodError } from 'zod';
import { portalForgotPasswordSchema } from '@ga10/shared';
import { buildContext, extractIp } from '@/server/http/context';
import { fromHttpError, json } from '@/server/http/response';
import { HttpError, ValidationError } from '@/server/http/errors';
import { checkPortalForgotPasswordRate } from '@/server/auth/rate-limit';
import { forgotPassword } from '@/server/services/portal-auth.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// Public — request a reset link (spec §3.1.6). 3/hour/email. Always 200 to
// avoid email enumeration.
export async function POST(req: NextRequest) {
  const ctx = buildContext({ ip: extractIp(req) });
  try {
    const raw = await req.json().catch(() => {
      throw new ValidationError('invalid_json');
    });
    const { email } = portalForgotPasswordSchema.parse(raw);
    await checkPortalForgotPasswordRate(email);
    await forgotPassword(ctx, email);
    return json({ ok: true });
  } catch (e) {
    if (e instanceof ZodError) return fromHttpError(new ValidationError(e.flatten()));
    if (e instanceof HttpError) return fromHttpError(e);
    ctx.logger.error({ err: e }, 'portal/forgot-password: unexpected error');
    return NextResponse.json({ error: { code: 'internal' } }, { status: 500 });
  }
}
