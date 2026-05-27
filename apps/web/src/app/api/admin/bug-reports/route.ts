import { withAuth } from '@/server/http/with-auth';
import { json, error } from '@/server/http/response';
import { bugReportListFiltersSchema } from '@/server/http/schemas/bug-reports';
import { listBugReportsService } from '@/server/services/bug-report.service';
import { requireBugReportPermission } from './_helpers';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = withAuth(async ({ req, ctx, claims }) => {
  await requireBugReportPermission(claims.roles, 'read');
  const url = new URL(req.url);
  const params = Object.fromEntries(url.searchParams.entries());
  const parsed = bugReportListFiltersSchema.safeParse(params);
  if (!parsed.success) return error(400, 'invalid', parsed.error.flatten());
  const result = await listBugReportsService(ctx, parsed.data);
  return json(result);
}, { csrf: false });
