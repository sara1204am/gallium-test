import { withAuth } from '@/server/http/with-auth';
import { json, error } from '@/server/http/response';
import { bugReportUserListQuerySchema } from '@/server/http/schemas/bug-reports';
import { listUserOwnBugReportsService } from '@/server/services/bug-report.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = withAuth(async ({ req, ctx, claims }) => {
  const url = new URL(req.url);
  const parsed = bugReportUserListQuerySchema.safeParse({
    limit: url.searchParams.get('limit') ?? 10,
  });
  if (!parsed.success) return error(400, 'invalid', parsed.error.flatten());
  const rows = await listUserOwnBugReportsService(ctx, claims.sub, parsed.data.limit);
  return json({ items: rows });
}, { csrf: false });
