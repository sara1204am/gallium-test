import { NextResponse, type NextRequest } from 'next/server';
import { ZodError } from 'zod';
import { portalResetPasswordSchema } from '@ga10/shared';
import { buildContext, extractIp } from '@/server/http/context';
import { fromHttpError, json } from '@/server/http/response';
import { HttpError, ValidationError } from '@/server/http/errors';
import { checkPortalResetPasswordRate } from '@/server/auth/rate-limit';
import { resetPassword } from '@/server/services/portal-auth.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// Public — apply a reset token (spec §3.1.7). 5/hour/IP. Bumps sessionVersion
// (invalidates all active tokens) — the client must re-login afterwards.
export async function POST(req: NextRequest) {
  const ctx = buildContext({ ip: extractIp(req) });
  try {
    const raw = await req.json().catch(() => {
      throw new ValidationError('invalid_json');
    });
    const input = portalResetPasswordSchema.parse(raw);
    await checkPortalResetPasswordRate(ctx.ip);
    await resetPassword(ctx, input.token, input.newPassword);
    return json({ ok: true });
  } catch (e) {
    if (e instanceof ZodError) return fromHttpError(new ValidationError(e.flatten()));
    if (e instanceof HttpError) return fromHttpError(e);
    ctx.logger.error({ err: e }, 'portal/reset-password: unexpected error');
    return NextResponse.json({ error: { code: 'internal' } }, { status: 500 });
  }
}
