import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { listMyAlertFeedService } from '@/server/services/notification-feed.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// The current user's recent alert notifications (read + unread). Auth only.
export const GET = withAuth(async ({ ctx, claims }) => {
  return json(await listMyAlertFeedService(ctx, claims.sub));
}, { csrf: false });
