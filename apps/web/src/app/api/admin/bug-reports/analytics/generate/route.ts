import { withAuth } from '@/server/http/with-auth';
import { json, error } from '@/server/http/response';
import { bugReportAnalyticsGenerateSchema } from '@/server/http/schemas/bug-reports';
import { bugReportAnalyticsQueue } from '@/server/queues/bug-report-analytics.queue';
import { requireBugReportPermission } from '../../_helpers';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const POST = withAuth(async ({ req, claims }) => {
  await requireBugReportPermission(claims.roles, 'read');
  const body = await req.json().catch(() => ({}));
  const parsed = bugReportAnalyticsGenerateSchema.safeParse(body ?? {});
  if (!parsed.success) return error(400, 'invalid', parsed.error.flatten());
  const job = await bugReportAnalyticsQueue.add('bug-report-analytics', {
    dateFrom: parsed.data.dateFrom,
    dateTo: parsed.data.dateTo,
    requestedBy: claims.sub,
  });
  return json({ jobId: String(job.id ?? ''), status: 'queued' });
});
