import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { reportGenerateQueue } from '@/server/queues/report-generate.queue';
import { prisma } from '@/server/prisma';
import { redis } from '@/server/redis';
import { getReportCacheStats } from '@/server/reports/report-cache';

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

  // Average generation time, derived from BullMQ completed-job timestamps
  // (processedOn → finishedOn). GeneratedReport has no completion timestamp, so
  // the queue is the source of truth for real durations. Grouped by output type
  // (pdf/docx) plus an overall average (finding C-7).
  const completedJobs = await reportGenerateQueue.getCompleted(0, 200);
  const durations: number[] = [];
  const byType = new Map<string, number[]>();
  for (const job of completedJobs) {
    if (typeof job.processedOn !== 'number' || typeof job.finishedOn !== 'number') continue;
    const ms = job.finishedOn - job.processedOn;
    if (ms < 0) continue;
    durations.push(ms);
    const type = String((job.data as { output?: string } | undefined)?.output ?? 'pdf');
    const list = byType.get(type) ?? [];
    list.push(ms);
    byType.set(type, list);
  }
  const avg = (xs: number[]) => (xs.length ? Math.round(xs.reduce((a, b) => a + b, 0) / xs.length) : 0);
  const avgGenerationMs = avg(durations);
  const avgGenerationMsByType = Object.fromEntries([...byType].map(([t, xs]) => [t, avg(xs)]));

  // Active workers + current job progress: each active job is being processed by
  // a worker, so its progress is the live job progress (finding C-7).
  const activeJobs = await reportGenerateQueue.getActive(0, 50);
  const activeWorkers = activeJobs.map((job) => ({
    jobId: job.id ?? null,
    progress: typeof job.progress === 'number' ? job.progress : 0,
    templateId: (job.data as { templateId?: string } | undefined)?.templateId ?? null,
    output: (job.data as { output?: string } | undefined)?.output ?? null,
  }));

  // Cache hit/miss ratio (C-9) — closes the metric C-7 left out.
  const cache = await getReportCacheStats(redis);

  return json({
    jobsByStatus: { waiting, active, completed, failed, delayed },
    throughputLast24h,
    errorRate: Math.round(errorRate * 10) / 10,
    totalLast24h,
    failedLast24h,
    avgGenerationMs,
    avgGenerationMsByType,
    activeWorkers,
    cache,
  });
}, { csrf: false, roles: ['admin', 'superadmin'] });
