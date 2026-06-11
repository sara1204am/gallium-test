import { json } from '@/server/http/response';
import { withPortalAuth } from '@/server/http/with-portal-auth';
import { markNotificationRead } from '@/server/services/portal-notifications.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const PATCH = withPortalAuth<{ id: string }>(async ({ ctx, claims, params }) => {
  await markNotificationRead(ctx, params.id, claims.beneficiaryId);
  return json({ ok: true });
});
