import { z } from 'zod';
import { json } from '@/server/http/response';
import { withPortalAuth } from '@/server/http/with-portal-auth';
import { getNotifications } from '@/server/services/portal-notifications.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const querySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  unread: z.coerce.boolean().default(false),
});

export const GET = withPortalAuth(async ({ req, ctx, claims }) => {
  const { searchParams } = new URL(req.url);
  const q = querySchema.parse({
    page: searchParams.get('page') ?? undefined,
    limit: searchParams.get('limit') ?? undefined,
    unread: searchParams.get('unread') ?? undefined,
  });

  const notifications = await getNotifications(ctx, claims.beneficiaryId, {
    page: q.page,
    limit: q.limit,
    unreadOnly: q.unread,
  });

  return json({ notifications, page: q.page, limit: q.limit });
}, { csrf: false });
