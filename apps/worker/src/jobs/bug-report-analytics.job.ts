// bug-report-analytics worker — aggregates statistics over the requested date
// range and (when budget allows) generates an LLM-backed pattern summary.
// Result is cached in `bug_report_analytics_cache` with a 4h TTL.
import { Worker } from 'bullmq';
import { redis } from '../redis';
import { prisma } from '../prisma';
import { logger } from '../logger';
import { complete } from '../ai/llm';

interface BugReportAnalyticsJobData {
  dateFrom?: string;
  dateTo?: string;
  requestedBy: string;
}

const CACHE_TTL_HOURS = 4;
const SKIP_BUDGET = process.env.BUG_REPORT_ANALYTICS_BUDGET_ENABLED === 'false';

export const bugReportAnalyticsWorker = new Worker<BugReportAnalyticsJobData>(
  'bug-report-analytics',
  async (job) => {
    const { dateFrom, dateTo } = job.data;
    await job.updateProgress(10);

    const dateFromDt = dateFrom ? new Date(dateFrom) : new Date(Date.now() - 30 * 86400_000);
    const dateToDt = dateTo ? new Date(dateTo) : new Date();

    const [byStatus, byPriority, bySeverity, byRoute] = await Promise.all([
      prisma.bug_report.groupBy({
        by: ['status'],
        where: { createdAt: { gte: dateFromDt, lte: dateToDt } },
        _count: { _all: true },
      }),
      prisma.bug_report.groupBy({
        by: ['priority'],
        where: { createdAt: { gte: dateFromDt, lte: dateToDt } },
        _count: { _all: true },
      }),
      prisma.bug_report.groupBy({
        by: ['severity'],
        where: { createdAt: { gte: dateFromDt, lte: dateToDt } },
        _count: { _all: true },
      }),
      prisma.bug_report.groupBy({
        by: ['pageUrl'],
        where: { createdAt: { gte: dateFromDt, lte: dateToDt } },
        _count: { _all: true },
        orderBy: { _count: { id: 'desc' } },
        take: 10,
      }),
    ]);

    const total = byStatus.reduce((a, r) => a + r._count._all, 0);

    await job.updateProgress(50);

    let aiAnalysis: string | null = null;
    if (!SKIP_BUDGET && total > 0) {
      const promptUser = `You are analyzing bug reports for a web application called Gallium.\nReports: ${total} from ${dateFromDt.toISOString()} to ${dateToDt.toISOString()}.\nDistribution by severity: ${JSON.stringify(bySeverity)}.\nDistribution by status: ${JSON.stringify(byStatus)}.\nDistribution by priority: ${JSON.stringify(byPriority)}.\nTop routes: ${JSON.stringify(byRoute)}.\n\nGenerate:\n1. Summary paragraph (3-4 sentences).\n2. Top 3-5 patterns with count and suggestion.\n3. Critical areas (routes that need attention).\n4. Recommendations for the dev team.\nReturn plain text in Spanish.`;
      try {
        aiAnalysis = await complete({
          system: 'You analyze bug-report metadata and produce actionable summaries.',
          user: promptUser,
          maxTokens: 800,
        });
      } catch (err) {
        logger.warn({ err }, 'bug-report-analytics: LLM call failed; skipping AI section');
      }
    }

    await job.updateProgress(80);

    const payload = {
      generatedAt: new Date().toISOString(),
      kpis: {
        total,
        open: byStatus.find((r) => r.status === 'open')?._count._all ?? 0,
        inProgress: byStatus.find((r) => r.status === 'in_progress')?._count._all ?? 0,
        resolvedThisWeek: byStatus.find((r) => r.status === 'resolved')?._count._all ?? 0,
      },
      byPriority: byPriority.map((r) => ({ key: r.priority ?? 'unset', count: r._count._all })),
      byStatus: byStatus.map((r) => ({ key: r.status, count: r._count._all })),
      trend: [] as Array<{ week: string; count: number }>,
      byRoute: byRoute.map((r) => ({ pageUrl: r.pageUrl ?? '', count: r._count._all })),
      aiAnalysis,
    };

    const expiresAt = new Date(Date.now() + CACHE_TTL_HOURS * 3600_000);
    await prisma.bug_report_analytics_cache.create({
      data: { data: payload as never, expiresAt },
    });

    await job.updateProgress(100);
    return { payload };
  },
  { connection: redis, concurrency: 1 },
);
