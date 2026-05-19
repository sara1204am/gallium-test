import { NextResponse, type NextRequest } from 'next/server';
import { ZodError } from 'zod';
import { verifyMagicLinkSchema } from '@/server/http/schemas/portal';
import { buildContext, extractIp } from '@/server/http/context';
import { fromHttpError, json } from '@/server/http/response';
import { HttpError, ValidationError } from '@/server/http/errors';
import { portalAccessCookie, portalCsrfCookie } from '@/server/auth/portal-cookies';
import { verifyMagicLink } from '@/server/services/person-account.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  const ctx = buildContext({ ip: extractIp(req) });
  try {
    const raw = await req.json().catch(() => {
      throw new ValidationError('invalid_json');
    });
    const input = verifyMagicLinkSchema.parse(raw);
    const result = await verifyMagicLink(ctx, input);
    const res = json({ account: result.account });
    res.cookies.set(portalAccessCookie(result.tokens.access));
    res.cookies.set(portalCsrfCookie(result.tokens.csrf));
    return res;
  } catch (e) {
    if (e instanceof ZodError) return fromHttpError(new ValidationError(e.flatten()));
    if (e instanceof HttpError) return fromHttpError(e);
    ctx.logger.error({ err: e }, 'portal/verify: unexpected error');
    return NextResponse.json({ error: { code: 'internal' } }, { status: 500 });
  }
}
