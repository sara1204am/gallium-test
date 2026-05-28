import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { reportGenerateQueue } from '@/server/queues/report-generate.queue';
import { prisma } from '@/server/prisma';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = withAuth(async () => {
  const [waiting, active, completed, failed, delayed] = await Promise.all([
    reportGenerateQueue.getWaitingCount(),
    reportGenerateQueue.getActiveCount(),
    reportGenerateQueue.getCompletedCount(),
    reportGenerateQueue.getFailedCount(),
    reportGenerateQueue.getDelayedCount(),
  ]);

  const since24h = new Date(Date.now() - 24 * 60 * 60 * 1000);

  // Throughput by hour over last 24h from GeneratedReport table
  const hourlyRows = await prisma.$queryRaw<Array<{ hour: string; count: bigint }>>`
    SELECT
      DATE_TRUNC('hour', created_at) AS hour,
      COUNT(*) AS count
    FROM generated_report
    WHERE created_at >= ${since24h}
    GROUP BY hour
    ORDER BY hour ASC
  `;
  const throughputLast24h = hourlyRows.map((r) => ({
    hour: r.hour,
    count: Number(r.count),
  }));

  // Error rate (last 24h)
  const [totalLast24h, failedLast24h] = await Promise.all([
    prisma.generatedReport.count({ where: { createdAt: { gte: since24h } } }),
    prisma.generatedReport.count({ where: { createdAt: { gte: since24h }, status: 'failed' } }),
  ]);
  const errorRate = totalLast24h > 0 ? (failedLast24h / totalLast24h) * 100 : 0;

  return json({
    jobsByStatus: { waiting, active, completed, failed, delayed },
    throughputLast24h,
    errorRate: Math.round(errorRate * 10) / 10,
    totalLast24h,
    failedLast24h,
  });
}, { csrf: false, roles: ['admin', 'superadmin'] });
