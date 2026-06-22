import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { analyticsQuerySchema } from '@/server/http/schemas/analytics';
import { monthlyStats } from '@/server/services/analytics.service';
import { ValidationError } from '@/server/http/errors';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = withAuth(async ({ ctx, req }) => {
  const url = new URL(req.url);
  const raw = Object.fromEntries(url.searchParams.entries());
  const parsed = analyticsQuerySchema.safeParse(raw);
  if (!parsed.success) throw new ValidationError(parsed.error.message);

  const now = new Date();
  const year = parsed.data.year ?? now.getUTCFullYear();
  const month = parsed.data.monthNum ?? now.getUTCMonth() + 1;

  const data = await monthlyStats(ctx, { year, month });
  return json(data);
}, { csrf: false });
