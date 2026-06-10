import { NextResponse, type NextRequest } from 'next/server';
import { ZodError } from 'zod';
import { portalResendVerificationSchema } from '@ga10/shared';
import { buildContext, extractIp } from '@/server/http/context';
import { fromHttpError, json } from '@/server/http/response';
import { HttpError, ValidationError } from '@/server/http/errors';
import { checkPortalResendVerificationRate } from '@/server/auth/rate-limit';
import { resendVerification } from '@/server/services/portal-auth.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// Public — re-issue the verification email (spec §3.1.3). 1/5min/email.
// Always 200 (enumeration-safe): the service silently no-ops on unknown emails.
export async function POST(req: NextRequest) {
  const ctx = buildContext({ ip: extractIp(req) });
  try {
    const raw = await req.json().catch(() => {
      throw new ValidationError('invalid_json');
    });
    const { email } = portalResendVerificationSchema.parse(raw);
    await checkPortalResendVerificationRate(email);
    await resendVerification(ctx, email);
    return json({ ok: true });
  } catch (e) {
    if (e instanceof ZodError) return fromHttpError(new ValidationError(e.flatten()));
    if (e instanceof HttpError) return fromHttpError(e);
    ctx.logger.error({ err: e }, 'portal/resend-verification: unexpected error');
    return NextResponse.json({ error: { code: 'internal' } }, { status: 500 });
  }
}
