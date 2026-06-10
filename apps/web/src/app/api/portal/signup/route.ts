import { NextResponse, type NextRequest } from 'next/server';
import { ZodError } from 'zod';
import { portalSignupSchema } from '@ga10/shared';
import { buildContext, extractIp } from '@/server/http/context';
import { fromHttpError, json } from '@/server/http/response';
import { HttpError, ValidationError } from '@/server/http/errors';
import { checkPortalSignupRate } from '@/server/auth/rate-limit';
import { signup } from '@/server/services/portal-auth.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// Public — beneficiary self-registration (spec §4.2). Rate limit 5/hour/IP.
export async function POST(req: NextRequest) {
  const ctx = buildContext({ ip: extractIp(req) });
  try {
    const raw = await req.json().catch(() => {
      throw new ValidationError('invalid_json');
    });
    const input = portalSignupSchema.parse(raw);
    await checkPortalSignupRate(ctx.ip);
    const result = await signup(ctx, input);
    return json({ beneficiaryId: result.beneficiaryId, email: result.email }, 201);
  } catch (e) {
    if (e instanceof ZodError) return fromHttpError(new ValidationError(e.flatten()));
    if (e instanceof HttpError) return fromHttpError(e);
    ctx.logger.error({ err: e }, 'portal/signup: unexpected error');
    return NextResponse.json({ error: { code: 'internal' } }, { status: 500 });
  }
}
