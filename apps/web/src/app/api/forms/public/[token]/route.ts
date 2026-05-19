// PUBLIC endpoint — token-gated form render + submit.
// GET fetches the form schema; POST submits the values.
// No auth required; the access token is the credential.
// CSRF is bypassed because there is no session cookie to defend; the token
// is single-use and short-lived, which serves the same purpose.
import { NextResponse, type NextRequest } from 'next/server';
import { ZodError } from 'zod';
import { buildContext, extractIp } from '@/server/http/context';
import { fromHttpError, json } from '@/server/http/response';
import { HttpError, ValidationError } from '@/server/http/errors';
import { consumeRateLimit } from '@/server/http/rate-limit';
import { redis } from '@/server/redis';
import { submitStandaloneSchema } from '@/server/http/schemas/standalone-forms';
import { getStandaloneByToken, submitStandalone } from '@/server/services/standalone-forms.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// Per-IP rate limits for this unauthenticated endpoint.
const GET_RATE_LIMIT = { name: 'public-form-get', points: 30, duration: 60 };
const POST_RATE_LIMIT = { name: 'public-form-post', points: 10, duration: 60 };

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ token: string }> },
) {
  const ctx = buildContext({ ip: extractIp(req) });
  try {
    await consumeRateLimit(redis, GET_RATE_LIMIT, ctx.ip);
    const { token } = await params;
    return json(await getStandaloneByToken(ctx, token));
  } catch (e) {
    if (e instanceof HttpError) return fromHttpError(e);
    ctx.logger.error({ err: e }, 'GET /api/forms/public/[token]: unexpected error');
    return NextResponse.json({ error: { code: 'internal' } }, { status: 500 });
  }
}

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ token: string }> },
) {
  const ctx = buildContext({ ip: extractIp(req) });
  try {
    await consumeRateLimit(redis, POST_RATE_LIMIT, ctx.ip);
    const { token } = await params;
    const raw = await req.json().catch(() => { throw new ValidationError('invalid_json'); });
    const input = submitStandaloneSchema.parse(raw);
    return json(await submitStandalone(ctx, token, input, extractIp(req)));
  } catch (e) {
    if (e instanceof ZodError) return fromHttpError(new ValidationError(e.flatten()));
    if (e instanceof HttpError) return fromHttpError(e);
    ctx.logger.error({ err: e }, 'POST /api/forms/public/[token]: unexpected error');
    return NextResponse.json({ error: { code: 'internal' } }, { status: 500 });
  }
}
