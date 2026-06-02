import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { NotFoundError, ForbiddenError } from '@/server/http/errors';
import { prisma } from '@/server/prisma';
import { storage } from '@/server/storage/storage';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const PRESIGN_TTL_SEC = 300; // 5 minutes

export const GET = withAuth<{ jobId: string }>(async ({ params, claims }) => {
  const { jobId } = await params;

  // The caller may pass either the BullMQ jobId (backend engine) or the
  // generatedReport UUID (frontend engine) — accept both.
  const report = await prisma.generatedReport.findFirst({
    where: { OR: [{ id: jobId }, { jobId }] },
    select: { id: true, status: true, filePath: true, requestedBy: true, output: true },
  });
  if (!report) throw new NotFoundError(`Report ${jobId}`);
  if (report.status !== 'done') {
    return json({ error: 'Report is not ready', status: report.status }, 409);
  }
  if (!report.filePath) throw new NotFoundError(`File for job ${jobId}`);

  // Only the requester (or admins) can download.
  // P1-3 role-claim-shape fix: claims.roles are UNPREFIXED (`admin`), populated
  // from role.name in extractAuthClaims. The previous `'role:admin'` literal was
  // prefixed and never matched, so admins were silently denied downloads.
  const isAdmin = claims.roles.includes('admin');
  if (!isAdmin && report.requestedBy !== claims.sub) {
    throw new ForbiddenError('not_your_report');
  }

  const downloadUrl = await storage.presign(report.filePath, 'get', PRESIGN_TTL_SEC);

  return json({ downloadUrl, expiresInSeconds: PRESIGN_TTL_SEC });
}, { csrf: false });
