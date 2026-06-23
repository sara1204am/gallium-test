import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { analyticsQuerySchema } from '@/server/http/schemas/analytics';
import { avgOutcomeImprovement } from '@/server/services/analytics.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = withAuth(async ({ req, ctx }) => {
  const q = analyticsQuerySchema.parse(Object.fromEntries(req.nextUrl.searchParams));
  const data = await avgOutcomeImprovement(ctx, {
    scaleCode: q.scaleCode,
    indicatorCode: q.indicatorCode,
  });
  return json(data);
}, { csrf: false });
