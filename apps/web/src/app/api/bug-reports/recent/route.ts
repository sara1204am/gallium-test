import { withAuth } from '@/server/http/with-auth';
import { json, error } from '@/server/http/response';
import { bugReportRecentQuerySchema } from '@/server/http/schemas/bug-reports';
import { getRecentByUserAndPageService } from '@/server/services/bug-report.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = withAuth(async ({ req, ctx, claims }) => {
  const url = new URL(req.url);
  const parsed = bugReportRecentQuerySchema.safeParse({
    pageUrl: url.searchParams.get('pageUrl') ?? '',
    hours: url.searchParams.get('hours') ?? 24,
  });
  if (!parsed.success) return error(400, 'invalid', parsed.error.flatten());
  const result = await getRecentByUserAndPageService(
    ctx,
    claims.sub,
    parsed.data.pageUrl,
    parsed.data.hours,
  );
  return json(result);
}, { csrf: false });
