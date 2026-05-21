// GA10 Task 3 — `GET /api/admin/bug-reports`.
// Lists bug reports with cursor pagination + filters (status, severity,
// userId, date range). Admin-gated.
import { withAuth } from '@/server/http/with-auth';
import { json, error } from '@/server/http/response';
import { bugReportQuerySchema } from '@/server/http/schemas/bug-reports';
import { listBugReportsService } from '@/server/services/bug-report.service';

export const GET = withAuth(async ({ req, ctx }) => {
  const { searchParams } = new URL(req.url);
  const parsed = bugReportQuerySchema.safeParse(Object.fromEntries(searchParams));
  if (!parsed.success) return error(400, 'invalid', parsed.error.flatten());
  return json(await listBugReportsService(ctx, parsed.data));
}, { csrf: false, roles: ['admin', 'superadmin'] });
