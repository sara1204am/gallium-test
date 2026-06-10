import { json } from '@/server/http/response';
import { withPortalAuth } from '@/server/http/with-portal-auth';
import { markAllNotificationsRead } from '@/server/services/portal-notifications.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const POST = withPortalAuth(async ({ ctx, claims }) => {
  await markAllNotificationsRead(ctx, claims.beneficiaryId);
  return json({ ok: true });
});
