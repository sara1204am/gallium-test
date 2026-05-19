import { json } from '@/server/http/response';
import { ValidationError } from '@/server/http/errors';
import { withPortalAuth } from '@/server/http/with-portal-auth';
import { verifyOtpSchema } from '@/server/http/schemas/portal';
import { portalAccessCookie } from '@/server/auth/portal-cookies';
import { verifyOtp } from '@/server/services/person-account.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const POST = withPortalAuth(async ({ req, ctx, claims }) => {
  const raw = await req.json().catch(() => {
    throw new ValidationError('invalid_json');
  });
  const input = verifyOtpSchema.parse(raw);
  const result = await verifyOtp(ctx, claims.sub, input);
  // Re-issue the access cookie with the upgraded otpVerifiedAt claim. CSRF
  // cookie stays the same — only the JWT needs rotating.
  const res = json({ otpVerifiedAt: result.otpVerifiedAt });
  res.cookies.set(portalAccessCookie(result.tokens.access));
  return res;
});
