import { NextResponse, type NextRequest } from 'next/server';
import { ZodError } from 'zod';
import { buildContext, extractIp } from '@/server/http/context';
import { fromHttpError, json } from '@/server/http/response';
import { HttpError, ValidationError } from '@/server/http/errors';
import { checkLoginRate } from '@/server/auth/rate-limit';
import { passkeyAuthenticateStartSchema } from '@/server/http/schemas/passkey';
import { startAuthenticationForEmail } from '@/server/services/passkey.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  const ctx = buildContext({ ip: extractIp(req) });
  try {
    const raw = await req.json().catch(() => {
      throw new ValidationError('invalid_json');
    });
    const input = passkeyAuthenticateStartSchema.parse(raw);
    await checkLoginRate(ctx.ip, input.email);
    const options = await startAuthenticationForEmail(ctx, input.email);
    return json({ options });
  } catch (e) {
    if (e instanceof ZodError) return fromHttpError(new ValidationError(e.flatten()));
    if (e instanceof HttpError) return fromHttpError(e);
    ctx.logger.error({ err: e }, 'passkey/authenticate/start: unexpected error');
    return NextResponse.json({ error: { code: 'internal' } }, { status: 500 });
  }
}
