import { NextResponse, type NextRequest } from 'next/server';
import { ZodError } from 'zod';
import { portalVerifyEmailSchema } from '@ga10/shared';
import { buildContext, extractIp } from '@/server/http/context';
import { fromHttpError, json } from '@/server/http/response';
import { HttpError, ValidationError } from '@/server/http/errors';
import { checkPortalVerifyEmailRate } from '@/server/auth/rate-limit';
import { verifyEmail } from '@/server/services/portal-auth.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// Public — consume the 6-char verification token (spec §4.2). 10/15min/IP.
export async function POST(req: NextRequest) {
  const ctx = buildContext({ ip: extractIp(req) });
  try {
    const raw = await req.json().catch(() => {
      throw new ValidationError('invalid_json');
    });
    const input = portalVerifyEmailSchema.parse(raw);
    await checkPortalVerifyEmailRate(ctx.ip);
    await verifyEmail(ctx, input.token);
    return json({ ok: true });
  } catch (e) {
    if (e instanceof ZodError) return fromHttpError(new ValidationError(e.flatten()));
    if (e instanceof HttpError) return fromHttpError(e);
    ctx.logger.error({ err: e }, 'portal/verify-email: unexpected error');
    return NextResponse.json({ error: { code: 'internal' } }, { status: 500 });
  }
}
