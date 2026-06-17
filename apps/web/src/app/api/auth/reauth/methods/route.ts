import { json } from '@/server/http/response';
import { withAuth } from '@/server/http/with-auth';
import { getReauthMethods } from '@/server/services/reauth.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// Which step-up methods the current user can use. GET → CSRF not required
// (read-only). The modal calls this on open to render the right inputs.
export const GET = withAuth(async ({ ctx, claims }) => {
  const methods = await getReauthMethods(ctx, claims.sub);
  return json(methods);
});
