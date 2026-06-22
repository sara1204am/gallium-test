import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { analyticsQuerySchema } from '@/server/http/schemas/analytics';
import { activityHoursTrend } from '@/server/services/analytics.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = withAuth(async ({ req, ctx }) => {
  const q = analyticsQuerySchema.parse(Object.fromEntries(req.nextUrl.searchParams));
  const data = await activityHoursTrend(ctx, q.weeks ?? 12);
  return json(data);
}, { csrf: false });
