import type { NextRequest } from 'next/server';
import { buildContext, extractIp } from '@/server/http/context';
import { json, error, fromHttpError } from '@/server/http/response';
import { HttpError } from '@/server/http/errors';
import { accessCookie, refreshCookie, csrfCookie } from '@/server/auth/cookies';
import { acceptInviteSchema } from '@/server/http/schemas/admin-user';
import { acceptInvitationService } from '@/server/services/invite.service';

// Public route — no auth required. The invitation token IS the proof of identity.
export async function POST(req: NextRequest) {
  try {
    const ctx = buildContext({ ip: extractIp(req) });

    const body = await req.json().catch(() => null);
    const parsed = acceptInviteSchema.safeParse(body);
    if (!parsed.success) return error(400, 'invalid', parsed.error.flatten());

    const result = await acceptInvitationService(ctx, parsed.data);

    const res = json(result.user, 201);
    res.cookies.set(accessCookie(result.tokens.access));
    res.cookies.set(refreshCookie(result.tokens.refresh));
    res.cookies.set(csrfCookie(result.tokens.csrf));
    return res;
  } catch (e) {
    if (e instanceof HttpError) return fromHttpError(e);
    throw e;
  }
}
