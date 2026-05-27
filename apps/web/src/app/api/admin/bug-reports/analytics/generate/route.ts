import { NextResponse } from 'next/server';
import { Queue } from 'bullmq';
import { withAuth } from '@/server/http/with-auth';
import { bullmqConnection } from '@/server/redis';

const bugReportAnalyticsQueue = new Queue('bug-report-analytics', {
  connection: bullmqConnection.connection,
});

export const POST = withAuth(async ({ ctx }) => {
  const job = await bugReportAnalyticsQueue.add('bug-report-analytics-generate', {
    requestedBy: ctx.user!.id,
  });
  return NextResponse.json({ jobId: job.id });
}, { roles: ['admin', 'superadmin'] });
