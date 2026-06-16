import { ZodError } from 'zod';
import { portalChangePasswordSchema } from '@ga10/shared';
import { fromHttpError, json } from '@/server/http/response';
import { ValidationError } from '@/server/http/errors';
import { withPortalAuth } from '@/server/http/with-portal-auth';
import { checkPortalChangePasswordRate } from '@/server/auth/rate-limit';
import { portalAccessCookie, portalCsrfCookie } from '@/server/auth/portal-cookies';
import { changePassword } from '@/server/services/portal-auth.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// Authenticated — change own password (spec §3.1.8). 5/hour/beneficiaryId.
// beneficiaryId comes from the JWT, never the body (cross-tenant §9.2). Bumps
// sessionVersion (closes other sessions) and re-issues this device's cookie.
export const POST = withPortalAuth(async ({ req, ctx, claims }) => {
  try {
    const raw = await req.json().catch(() => {
      throw new ValidationError('invalid_json');
    });
    const input = portalChangePasswordSchema.parse(raw);
    await checkPortalChangePasswordRate(claims.beneficiaryId);
    const session = await changePassword(
      ctx,
      claims.beneficiaryId,
      input.currentPassword,
      input.newPassword,
      {
        userAgent: req.headers.get('user-agent') ?? '',
        ip: ctx.ip,
      },
    );
    const res = json({ ok: true });
    res.cookies.set(portalAccessCookie(session.access));
    res.cookies.set(portalCsrfCookie(session.csrf));
    return res;
  } catch (e) {
    if (e instanceof ZodError) return fromHttpError(new ValidationError(e.flatten()));
    throw e;
  }
});
