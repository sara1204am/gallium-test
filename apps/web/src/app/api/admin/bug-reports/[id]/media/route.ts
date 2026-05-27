// GA10 Task 3 — `GET /api/admin/bug-reports/[id]/media`.
// Returns short-TTL (15-minute) presigned MinIO URLs for the screenshot
// and screen-recording attachments. Always 15 minutes per reqs.md:2497.
import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { getBugReportMediaService } from '@/server/services/bug-report.service';

interface RouteParams {
  id: string;
}

export const GET = withAuth<RouteParams>(async ({ ctx, params }) => {
  return json(
    await getBugReportMediaService(
      { prisma: ctx.prisma, userId: ctx.user!.id, roles: ctx.user!.roles },
      params.id,
    ),
  );
}, { csrf: false, roles: ['admin', 'superadmin'] });
