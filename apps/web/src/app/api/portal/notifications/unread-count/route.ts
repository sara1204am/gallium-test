import { json } from '@/server/http/response';
import { withPortalAuth } from '@/server/http/with-portal-auth';
import { getUnreadCount } from '@/server/services/portal-notifications.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = withPortalAuth(async ({ ctx, claims }) => {
  const count = await getUnreadCount(ctx, claims.beneficiaryId);
  return json({ count });
}, { csrf: false });
