import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { NotFoundError } from '@/server/http/errors';
import { prisma } from '@/server/prisma';
import { reportGenerateQueue } from '@/server/queues/report-generate.queue';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = withAuth<{ jobId: string }>(async ({ params }) => {
  const { jobId } = await params;

  const report = await prisma.generatedReport.findFirst({
    where: { jobId },
    select: { id: true, status: true, hash: true, errorMessage: true, engine: true },
  });
  if (!report) throw new NotFoundError(`Job ${jobId}`);

  // Also check the actual BullMQ job state for live progress
  const job = await reportGenerateQueue.getJob(jobId);
  const jobState = job ? await job.getState() : null;
  const progress = job?.progress;

  return json({
    jobId,
    generatedReportId: report.id,
    status: report.status,
    jobState,
    progress: typeof progress === 'number' ? progress : null,
    hash: report.hash ?? null,
    error: report.errorMessage ?? null,
  });
}, { csrf: false });
