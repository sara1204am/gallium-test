// GET /api/push/vapid-public-key — hand the browser the VAPID public key it
// needs to call `pushManager.subscribe({ applicationServerKey })` (PUSH-005).
//
// Returns 503 when push is not configured on this deployment (no VAPID keypair
// in the environment) so the client can show a "push unavailable" state rather
// than failing opaquely.
import { error, json } from '@/server/http/response';
import { withAuth } from '@/server/http/with-auth';
import { getVapidPublicKey } from '@/server/services/push.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = withAuth(async () => {
  const publicKey = getVapidPublicKey();
  if (!publicKey) {
    return error(503, 'push_not_configured');
  }
  return json({ publicKey });
});
