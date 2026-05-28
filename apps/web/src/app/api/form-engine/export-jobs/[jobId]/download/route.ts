/**
 * GET /api/form-engine/export-jobs/[jobId]/download
 *
 * Generates a short-lived presigned GET URL for a completed export job.
 * Only the user who requested the job can download it.
 *
 * Casbin: caller must hold a valid session (withAuth); ownership is
 * verified explicitly (requestedBy === ctx.user.id).
 */

import { GetObjectCommand } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { json } from '@/server/http/response';
import { ForbiddenError, NotFoundError, BadRequestError } from '@/server/http/errors';
import { withAuth } from '@/server/http/with-auth';
import { s3Client } from '@/server/storage/client';
import { storageEnv } from '@/server/storage/env';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Params = { jobId: string };

const PRESIGN_TTL_SEC = 60 * 60; // 1 hour

export const GET = withAuth<Params>(async ({ ctx, claims, params }) => {
  const { jobId } = params;

  const job = await ctx.prisma.form_export_job.findUnique({
    where: { id: jobId },
  });
  if (!job) throw new NotFoundError('export_job_not_found');

  // Only the job owner may download.
  if (job.requestedBy !== claims.sub) throw new ForbiddenError('export_job_access_denied');

  if (job.status !== 'done') {
    throw new BadRequestError('export_job_not_ready', { status: job.status });
  }

  if (!job.storageKey) {
    throw new BadRequestError('export_job_missing_key');
  }

  const command = new GetObjectCommand({
    Bucket: storageEnv.MINIO_BUCKET,
    Key: job.storageKey,
  });

  const downloadUrl = await getSignedUrl(s3Client, command, {
    expiresIn: PRESIGN_TTL_SEC,
  });

  return json({ downloadUrl });
});
