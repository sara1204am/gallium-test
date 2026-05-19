import Handlebars from 'handlebars';
import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { NotFoundError } from '@/server/http/errors';
import { getTemplate, logExecution } from '@/server/services/report-runner.service';
import { reportQueue, type ReportJobResult } from '@/server/queues/report.queue';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = withAuth<{ jobId: string }>(async ({ ctx, params }) => {
  const { jobId } = params;
  const job = await reportQueue.getJob(jobId);
  if (!job) throw new NotFoundError('job_not_found');

  const state = await job.getState();

  if (state === 'waiting' || state === 'delayed' || state === 'prioritized' || state === 'waiting-children') {
    return json({ status: 'pending' });
  }

  if (state === 'active') {
    const progress = typeof job.progress === 'number' ? job.progress : 0;
    return json({ status: 'running', progress });
  }

  if (state === 'failed') {
    return json({ status: 'failed', error: job.failedReason ?? 'unknown_error' });
  }

  // completed
  const data = job.returnvalue as ReportJobResult | null;
  if (!data) return json({ status: 'failed', error: 'missing_result' });

  const { format, templateId, userId } = job.data;

  // Log execution once per job (best-effort).
  await logExecution(ctx, {
    templateId,
    userId,
    params: job.data.rawParams as Record<string, unknown>,
    format,
    rowCount: data.rows.length,
    durationMs: job.finishedOn && job.processedOn ? job.finishedOn - job.processedOn : null,
  });

  if (format === 'html') {
    const row = await getTemplate(ctx, templateId);
    const compiled = Handlebars.compile(row.template, { noEscape: false });
    const html = compiled(data);
    return json({ status: 'done', format: 'html', html });
  }

  // csv / xlsx: client fetches /download
  const row = await getTemplate(ctx, templateId).catch(() => null);
  const safeName = row ? row.name.replace(/[^a-z0-9]/gi, '_').toLowerCase() : 'report';
  return json({ status: 'done', format, filename: `${safeName}.${format}` });
}, { csrf: false });
