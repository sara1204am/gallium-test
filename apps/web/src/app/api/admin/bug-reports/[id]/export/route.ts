import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { bugReportPdfQueue } from '@/server/queues/bug-report-pdf.queue';
import { requireBugReportPermission } from '../../_helpers';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Params = { id: string };

export const POST = withAuth<Params>(async ({ claims, params }) => {
  await requireBugReportPermission(claims.roles, 'read');
  const job = await bugReportPdfQueue.add('bug-report-pdf', {
    type: 'single',
    bugReportId: params.id,
    requestedBy: claims.sub,
  });
  return json({ jobId: String(job.id ?? ''), status: 'queued' });
});
