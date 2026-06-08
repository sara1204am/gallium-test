import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { ForbiddenError, NotFoundError } from '@/server/http/errors';
import { getBugReportDetailService } from '@/server/services/bug-report.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Params = { id: string };

// Detail endpoint scoped to the reporting user. Mirrors the admin endpoint but
// rejects access to other users' reports — admins must use /api/admin/bug-reports.
export const GET = withAuth<Params>(async ({ ctx, claims, params }) => {
  const result = await getBugReportDetailService(ctx, params.id);
  if (!result) throw new NotFoundError('bug_report_not_found');
  if (result.userId !== claims.sub) throw new ForbiddenError('not_owner');
  return json(result);
}, { csrf: false });
