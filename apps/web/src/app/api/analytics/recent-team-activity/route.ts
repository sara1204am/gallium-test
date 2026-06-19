import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { analyticsQuerySchema } from '@/server/http/schemas/analytics';
import { recentTeamActivity } from '@/server/services/analytics.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = withAuth(async ({ req, ctx }) => {
  const q = analyticsQuerySchema.parse(Object.fromEntries(req.nextUrl.searchParams));
  const data = await recentTeamActivity(ctx, q.limit ?? 10);
  return json({ rows: data });
}, { csrf: false });
