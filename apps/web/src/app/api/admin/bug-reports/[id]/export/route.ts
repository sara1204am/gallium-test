import { NextResponse } from 'next/server';
import { Queue } from 'bullmq';
import { withAuth } from '@/server/http/with-auth';
import { bullmqConnection } from '@/server/redis';

const bugReportPdfQueue = new Queue('bug-report-pdf', {
  connection: bullmqConnection.connection,
});

interface RouteParams {
  id: string;
}

export const GET = withAuth<RouteParams>(async ({ ctx, params }) => {
  const job = await bugReportPdfQueue.add('bug-report-single-pdf', {
    type: 'single',
    bugReportId: params.id,
    requestedBy: ctx.user!.id,
  });
  return NextResponse.json({ jobId: job.id, status: 'queued' });
}, { csrf: false, roles: ['admin', 'superadmin'] });
