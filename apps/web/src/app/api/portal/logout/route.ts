import { json } from '@/server/http/response';
import { withPortalAuth } from '@/server/http/with-portal-auth';
import { clearPortalCookies } from '@/server/auth/portal-cookies';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// Authenticated — clear the portal session cookies (spec §3.1.9). Stateless:
// the JWT is short-lived and the cookies are wiped here; no server-side token
// store to revoke.
export const POST = withPortalAuth(async () => {
  const res = json({ ok: true });
  for (const cookie of clearPortalCookies()) {
    res.cookies.set(cookie);
  }
  return res;
});
