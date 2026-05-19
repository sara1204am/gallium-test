import { json } from '@/server/http/response';
import { withPortalAuth } from '@/server/http/with-portal-auth';
import { getOwnBeneficiary } from '@/server/services/portal.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = withPortalAuth(async ({ ctx, claims }) => {
  const me = await getOwnBeneficiary(ctx, claims);
  return json({ me, otpVerified: claims.otpVerifiedAt > 0 });
}, { csrf: false });
