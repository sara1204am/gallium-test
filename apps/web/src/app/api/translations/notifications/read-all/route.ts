/**
 * PATCH /api/translations/notifications/read-all — mark every notification read.
 */
import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { NotificationsService } from '@/server/services/translations/notifications.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const PATCH = withAuth(
  async ({ ctx }) => {
    const result = await new NotificationsService(ctx).markAllRead();
    return json({ updated: result.count });
  },
  { roles: ['admin', 'developer'] },
);
