import { NextResponse, type NextRequest } from 'next/server';
import { ZodError } from 'zod';
import { requestMagicLinkSchema } from '@/server/http/schemas/portal';
import { buildContext, extractIp } from '@/server/http/context';
import { fromHttpError, json } from '@/server/http/response';
import { HttpError, ValidationError } from '@/server/http/errors';
import { requestMagicLink } from '@/server/services/person-account.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  const ctx = buildContext({ ip: extractIp(req) });
  try {
    const raw = await req.json().catch(() => {
      throw new ValidationError('invalid_json');
    });
    const input = requestMagicLinkSchema.parse(raw);
    const result = await requestMagicLink(ctx, { email: input.email, ip: ctx.ip });
    return json(result);
  } catch (e) {
    if (e instanceof ZodError) return fromHttpError(new ValidationError(e.flatten()));
    if (e instanceof HttpError) return fromHttpError(e);
    ctx.logger.error({ err: e }, 'portal/magic-link: unexpected error');
    return NextResponse.json({ error: { code: 'internal' } }, { status: 500 });
  }
}
