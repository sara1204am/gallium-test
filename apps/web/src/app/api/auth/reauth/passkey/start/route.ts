import { json } from '@/server/http/response';
import { withAuth } from '@/server/http/with-auth';
import { startReauthPasskey } from '@/server/services/reauth.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// Generate WebAuthn assertion options for a step-up passkey check. Mutates
// state (stores a 'reauth' challenge) → CSRF enforced by default, same guard
// as POST /api/auth/reauth.
export const POST = withAuth(async ({ ctx, claims }) => {
  const options = await startReauthPasskey(ctx, claims.sub);
  return json({ options });
});
