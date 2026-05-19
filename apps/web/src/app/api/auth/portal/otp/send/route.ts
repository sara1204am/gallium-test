import { json } from '@/server/http/response';
import { withPortalAuth } from '@/server/http/with-portal-auth';
import { sendOtp } from '@/server/services/person-account.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const POST = withPortalAuth(async ({ ctx, claims }) => {
  const result = await sendOtp(ctx, claims.sub);
  return json(result);
});
