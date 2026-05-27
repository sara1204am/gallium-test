import { withAuth } from '@/server/http/with-auth';
import { json, error } from '@/server/http/response';
import { bugReportStatusUpdateSchema } from '@/server/http/schemas/bug-reports';
import {
  getBugReportService,
  updateBugReportStatusService,
} from '@/server/services/bug-report.service';
import type { BugReportStatus } from '@ga10/shared';

interface RouteParams {
  id: string;
}

export const GET = withAuth<RouteParams>(async ({ ctx, params }) => {
  return json(
    await getBugReportService(
      { prisma: ctx.prisma, userId: ctx.user!.id, roles: ctx.user!.roles },
      params.id,
    ),
  );
}, { csrf: false, roles: ['admin', 'superadmin'] });

export const PATCH = withAuth<RouteParams>(async ({ req, ctx, params }) => {
  const body = await req.json().catch(() => null);
  const parsed = bugReportStatusUpdateSchema.safeParse(body);
  if (!parsed.success) return error(400, 'invalid', parsed.error.flatten());
  const updated = await updateBugReportStatusService(
    { prisma: ctx.prisma, userId: ctx.user!.id, roles: ctx.user!.roles },
    params.id,
    parsed.data.status as BugReportStatus,
  );
  return json(updated);
}, { roles: ['admin', 'superadmin'] });
