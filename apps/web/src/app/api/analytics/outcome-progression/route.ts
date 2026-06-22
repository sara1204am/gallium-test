import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { ValidationError } from '@/server/http/errors';
import { analyticsQuerySchema } from '@/server/http/schemas/analytics';
import { outcomeProgression } from '@/server/services/analytics.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = withAuth(async ({ req, ctx }) => {
  const q = analyticsQuerySchema.parse(Object.fromEntries(req.nextUrl.searchParams));
  if (!q.indicatorId) throw new ValidationError('indicatorId_required');
  const data = await outcomeProgression(ctx, q.indicatorId);
  return json(data);
}, { csrf: false });
