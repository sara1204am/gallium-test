import { json } from '@/server/http/response';
import { withAuth } from '@/server/http/with-auth';
import { acceptActiveStaffConsentService } from '@/server/services/consent.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// Authenticated staff gate: accept the currently-active staff agreement for the
// logged-in user. Idempotent — a repeat POST is a no-op.
export const POST = withAuth(async ({ ctx }) => {
  await acceptActiveStaffConsentService(ctx);
  return json({ ok: true });
});
