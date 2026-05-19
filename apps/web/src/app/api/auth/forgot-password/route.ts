import { NextResponse, type NextRequest } from 'next/server';
import { ZodError } from 'zod';
import { forgotPasswordInputSchema } from '@/server/http/schemas/auth';
import { buildContext, extractIp } from '@/server/http/context';
import { fromHttpError, json } from '@/server/http/response';
import { HttpError, ValidationError } from '@/server/http/errors';
import { checkForgotPasswordRate } from '@/server/auth/rate-limit';
import { requestPasswordReset } from '@/server/services/password-reset.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  const ctx = buildContext({ ip: extractIp(req) });
  try {
    const raw = await req.json().catch(() => { throw new ValidationError('invalid_json'); });
    const { email } = forgotPasswordInputSchema.parse(raw);

    await checkForgotPasswordRate(ctx.ip, email);
    await requestPasswordReset(ctx, email);

    // Always 200 — never reveal whether the email exists.
    return json({ ok: true });
  } catch (e) {
    if (e instanceof ZodError) return fromHttpError(new ValidationError(e.flatten()));
    if (e instanceof HttpError) return fromHttpError(e);
    ctx.logger.error({ err: e }, 'forgot-password: unexpected error');
    return NextResponse.json({ error: { code: 'internal' } }, { status: 500 });
  }
}
