import { json } from '@/server/http/response';
import { withPortalAuth } from '@/server/http/with-portal-auth';
import { listOwnDms } from '@/server/services/portal.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// OTP is required to view the DMS index — staff often attach scanned
// identity documents and we want a 2nd factor before exposing them.
export const GET = withPortalAuth(async ({ ctx, claims }) => {
  const items = await listOwnDms(ctx, claims);
  return json({ items });
}, { csrf: false, otpRequired: true });
