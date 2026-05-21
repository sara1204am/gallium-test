// GA10 Task 3 — `GET / PATCH /api/admin/bug-reports/[id]`.
//   GET   → fetch a single bug report (detail modal).
//   PATCH → update status (open → in_progress → resolved → closed; closed → open).
// Both admin-gated.
import { withAuth } from '@/server/http/with-auth';
import { json, error } from '@/server/http/response';
import { bugReportStatusUpdateSchema } from '@/server/http/schemas/bug-reports';
import {
  getBugReportService,
  updateBugReportStatusService,
} from '@/server/services/bug-report.service';

interface RouteParams {
  id: string;
}

export const GET = withAuth<RouteParams>(async ({ ctx, params }) => {
  return json(await getBugReportService(ctx, params.id));
}, { csrf: false, roles: ['admin', 'superadmin'] });

export const PATCH = withAuth<RouteParams>(async ({ req, ctx, params }) => {
  const body = await req.json().catch(() => null);
  const parsed = bugReportStatusUpdateSchema.safeParse(body);
  if (!parsed.success) return error(400, 'invalid', parsed.error.flatten());
  const updated = await updateBugReportStatusService(ctx, params.id, parsed.data.status);
  return json(updated);
}, { roles: ['admin', 'superadmin'] });
