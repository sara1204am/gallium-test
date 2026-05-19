import { json } from '@/server/http/response';
import { withAuth } from '@/server/http/with-auth';
import { acceptStaffConsent } from '@/server/services/user-profile.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const CURRENT_CONSENT_VERSION = '1.0';

export const POST = withAuth(async ({ ctx, claims }) => {
  await acceptStaffConsent(ctx, claims.sub, CURRENT_CONSENT_VERSION);
  return json({ ok: true });
});
