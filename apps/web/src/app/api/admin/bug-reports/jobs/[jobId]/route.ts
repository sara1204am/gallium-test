import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { NotFoundError } from '@/server/http/errors';
import { bugReportPdfQueue } from '@/server/queues/bug-report-pdf.queue';
import { bugReportAnalyticsQueue } from '@/server/queues/bug-report-analytics.queue';
import { requireBugReportPermission } from '../../_helpers';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Params = { jobId: string };

export const GET = withAuth<Params>(async ({ req, claims, params }) => {
  await requireBugReportPermission(claims.roles, 'read');
  const url = new URL(req.url);
  const queueName = url.searchParams.get('queue') ?? 'bug-report-pdf';
  const queue = queueName === 'bug-report-analytics' ? bugReportAnalyticsQueue : bugReportPdfQueue;
  const job = await queue.getJob(params.jobId);
  if (!job) throw new NotFoundError('job_not_found');
  const state = await job.getState();
  if (state === 'completed') {
    return json({ status: 'done', result: job.returnvalue });
  }
  if (state === 'failed') {
    return json({ status: 'failed', error: job.failedReason ?? 'unknown_error' });
  }
  if (state === 'active') {
    const progress = typeof job.progress === 'number' ? job.progress : 0;
    return json({ status: 'running', progress });
  }
  return json({ status: 'pending' });
}, { csrf: false });
