import { json } from '@/server/http/response';
import { withAuth } from '@/server/http/with-auth';
import { completeWelcome } from '@/server/services/user-profile.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const POST = withAuth(async ({ ctx, claims }) => {
  await completeWelcome(ctx, claims.sub);
  return json({ ok: true });
});
