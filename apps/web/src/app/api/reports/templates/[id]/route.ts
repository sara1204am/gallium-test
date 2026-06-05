import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { NotFoundError, ForbiddenError } from '@/server/http/errors';
import { prisma } from '@/server/prisma';
import { isReportPublisher } from '@/server/services/report-acl.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// Returns name + datasources + declared parameters so wizards can render the
// param inputs the report actually requires (params live at the report level).
export const GET = withAuth<{ id: string }>(async ({ params }) => {
  const { id } = await params;
  const template = await prisma.reportTemplate.findFirst({
    where: { id, softDelete: false },
    select: { id: true, name: true, datasources: true, parameters: true, requiresDocusealSignature: true },
  });
  if (!template) throw new NotFoundError(`Template ${id}`);
  return json(template);
}, { csrf: false });

export const DELETE = withAuth<{ id: string }>(async ({ params, claims }) => {
  const { id } = await params;

  const template = await prisma.reportTemplate.findFirst({
    where: { id, softDelete: false },
    select: { id: true, ownerId: true },
  });
  if (!template) throw new NotFoundError(`Template ${id}`);

  // P1-3: admin-override sourced from Casbin (report:publish write) instead of a
  // hardcoded role-name comparison, so user-level grants/denies are honored.
  const isAdmin = await isReportPublisher({ userId: claims.sub, roles: claims.roles });
  if (!isAdmin && template.ownerId !== claims.sub) {
    throw new ForbiddenError('not_your_template');
  }

  await prisma.reportTemplate.update({
    where: { id },
    data: { softDelete: true, updatedAt: Date.now() / 1000 },
  });

  return json({ ok: true });
}, { csrf: true });
