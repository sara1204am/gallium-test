import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { NotFoundError, ForbiddenError } from '@/server/http/errors';
import { prisma } from '@/server/prisma';
import { getSignatureStatus } from '@/server/reports/docuseal/service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = withAuth<{ generatedReportId: string }>(async ({ params, claims }) => {
  const { generatedReportId } = await params;

  const report = await prisma.generatedReport.findUnique({
    where: { id: generatedReportId },
    select: { id: true, requestedBy: true },
  });
  if (!report) throw new NotFoundError(`Report ${generatedReportId}`);

  // claims.roles are UNPREFIXED (`admin`); mirrors download/[jobId]/route.ts.
  const isAdmin = claims.roles.includes('admin');
  if (!isAdmin && report.requestedBy !== claims.sub) {
    throw new ForbiddenError('not_your_report');
  }

  const status = await getSignatureStatus(generatedReportId);
  return json(status ?? { status: 'none' });
}, { csrf: false });
