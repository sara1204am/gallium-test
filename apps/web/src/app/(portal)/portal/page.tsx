import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { PORTAL_COOKIE_NAMES } from '@/server/auth/portal-cookies';
import { verifyPortalAccessToken } from '@/server/auth/portal-jwt';
import { buildContext } from '@/server/http/context';
import { getOwnBeneficiary } from '@/server/services/portal.service';
import { PortalDashboard } from './dashboard';

export const dynamic = 'force-dynamic';

// RSC entry point. The edge middleware has already verified the cookie
// signature; here we decode the JWT to drive the RSC render and pre-fetch
// the beneficiary so the first paint shows real content.
export default async function PortalHomePage() {
  const cookieStore = await cookies();
  const token = cookieStore.get(PORTAL_COOKIE_NAMES.access)?.value;
  if (!token) redirect('/portal/login');

  let claims: Awaited<ReturnType<typeof verifyPortalAccessToken>>;
  try {
    claims = await verifyPortalAccessToken(token);
  } catch {
    redirect('/portal/login');
  }

  const ctx = buildContext({});
  const me = await getOwnBeneficiary(ctx, claims);

  return (
    <PortalDashboard
      me={me}
      otpVerified={claims.otpVerifiedAt > 0}
    />
  );
}
