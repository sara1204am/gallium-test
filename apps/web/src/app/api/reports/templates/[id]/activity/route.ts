import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { NotFoundError, ForbiddenError } from '@/server/http/errors';
import { prisma } from '@/server/prisma';
import { isReportPublisher } from '@/server/services/report-acl.service';
import { getTemplateActivity } from '@/server/reports/template-activity.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// Generation + signature activity for a template. Restricted to the template
// owner or a report publisher/admin (it exposes who generated each report).
export const GET = withAuth<{ id: string }>(async ({ params, claims }) => {
  const { id } = await params;

  const template = await prisma.reportTemplate.findFirst({
    where: { id, softDelete: false },
    select: { id: true, ownerId: true },
  });
  if (!template) throw new NotFoundError(`Template ${id}`);

  const isAdmin = await isReportPublisher({ userId: claims.sub, roles: claims.roles });
  if (!isAdmin && template.ownerId !== claims.sub) {
    throw new ForbiddenError('not_your_template');
  }

  const rows = await getTemplateActivity(id);
  return json({ rows });
}, { csrf: false });
