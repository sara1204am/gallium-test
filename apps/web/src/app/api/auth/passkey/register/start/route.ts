import { json } from '@/server/http/response';
import { withAuth } from '@/server/http/with-auth';
import { startRegistrationForUser } from '@/server/services/passkey.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const POST = withAuth(async ({ ctx, claims }) => {
  const options = await startRegistrationForUser(ctx, claims.sub);
  return json({ options });
});
