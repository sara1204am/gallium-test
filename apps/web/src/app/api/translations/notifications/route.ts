/**
 * GET /api/translations/notifications — last 20 + unread count.
 */
import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { NotificationsService } from '@/server/services/translations/notifications.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = withAuth(
  async ({ ctx }) => {
    const result = await new NotificationsService(ctx).list();
    return json(result);
  },
  { roles: ['admin', 'developer'], csrf: false },
);
