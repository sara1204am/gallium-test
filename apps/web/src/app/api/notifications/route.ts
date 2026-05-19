import { json } from '@/server/http/response';
import { withAuth } from '@/server/http/with-auth';
import { listNotificationsService } from '@/server/services/notification.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = withAuth(async ({ req, ctx, claims }) => {
  const search = req.nextUrl.searchParams;
  const unreadOnly = search.get('unread') === '1';
  const limit = Math.min(100, Math.max(1, Number(search.get('limit') ?? 50)));
  const cursor = search.get('cursor') ?? undefined;

  const result = await listNotificationsService(ctx, claims.sub, { unreadOnly, limit, cursor });
  return json(result);
});
