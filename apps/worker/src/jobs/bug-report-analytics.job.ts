import { Worker } from 'bullmq';
import { Prisma } from '@prisma/client';
import { redis } from '../redis';
import { prisma } from '../prisma';
import { logger } from '../logger';
import { env } from '../env';
import { buildAiClient, hasAiKey } from '../ai/openai-client';

interface AnalyticsJobData {
  dateRange: { from: string; to: string };
  requestedBy: string;
}

interface AnalyticsResult {
  totalReports: number;
  bySeverity: Record<string, number>;
  byStatus: Record<string, number>;
  byPriority: Record<string, number>;
  topRoutes: Array<{ path: string; count: number }>;
  avgResolutionHours: number;
  trendDirection: 'up' | 'down' | 'stable';
  patterns: string;
}

function extractPathPattern(pageUrl: string | null): string {
  if (!pageUrl) return '(unknown)';
  try {
    const u = new URL(pageUrl);
    return u.pathname || '(unknown)';
  } catch {
    return pageUrl;
  }
}

export const bugReportAnalyticsWorker = new Worker<AnalyticsJobData>(
  'bug-report-analytics',
  async (job) => {
    const { dateRange, requestedBy } = job.data;
    const from = new Date(dateRange.from);
    const to = new Date(dateRange.to);

    await job.updateProgress(10);

    const [totalReports, bySeverity, byStatus, byPriority, topRouteRows, resolutionRows] =
      await Promise.all([
        prisma.bug_report.count({
          where: { createdAt: { gte: from, lte: to } },
        }),
        prisma.bug_report.groupBy({
          by: ['severity'],
          where: { createdAt: { gte: from, lte: to } },
          _count: { _all: true },
        }),
        prisma.bug_report.groupBy({
          by: ['status'],
          where: { createdAt: { gte: from, lte: to } },
          _count: { _all: true },
        }),
        prisma.bug_report.groupBy({
          by: ['priority'],
          where: { createdAt: { gte: from, lte: to } },
          _count: { _all: true },
        }),
        prisma.$queryRaw<{ path: string; count: bigint }[]>(Prisma.sql`
          SELECT
            page_url AS path,
            COUNT(*) AS count
          FROM bug_report
          WHERE created_at >= ${from}
            AND created_at <= ${to}
            AND page_url IS NOT NULL
            AND duplicate_of IS NULL
          GROUP BY page_url
          ORDER BY count DESC
          LIMIT 10
        `),
        prisma.$queryRaw<{ avg_hours: number }[]>(Prisma.sql`
          SELECT COALESCE(
            AVG(EXTRACT(EPOCH FROM (h.created_at - br.created_at)) / 3600),
            0
          ) AS avg_hours
          FROM bug_report br
          JOIN bug_report_history h ON h.bug_report_id = br.id
          WHERE br.created_at >= ${from}
            AND br.created_at <= ${to}
            AND h.to_status = 'closed'
        `),
      ]);

    const severityMap: Record<string, number> = {};
    for (const s of bySeverity) {
      severityMap[s.severity] = s._count._all;
    }

    const statusMap: Record<string, number> = {};
    for (const s of byStatus) {
      statusMap[s.status] = s._count._all;
    }

    const priorityMap: Record<string, number> = {};
    for (const p of byPriority) {
      if (p.priority) priorityMap[p.priority] = p._count._all;
    }

    const topRoutes = topRouteRows.map((r) => {
      const path = extractPathPattern(r.path);
      return { path, count: Number(r.count ?? 0n) };
    });

    const avgResolutionHours = Math.round((resolutionRows[0]?.avg_hours ?? 0) * 100) / 100;

    // Trend direction: compare first half vs second half of the range.
    const midPoint = new Date((from.getTime() + to.getTime()) / 2);
    const [firstHalf, secondHalf] = await Promise.all([
      prisma.bug_report.count({
        where: { createdAt: { gte: from, lte: midPoint } },
      }),
      prisma.bug_report.count({
        where: { createdAt: { gte: midPoint, lte: to } },
      }),
    ]);
    const trendDirection: 'up' | 'down' | 'stable' =
      secondHalf > firstHalf * 1.2
        ? 'up'
        : secondHalf < firstHalf * 0.8
          ? 'down'
          : 'stable';

    await job.updateProgress(50);

    // Pattern analysis via LLM.
    let patterns = '';
    if (hasAiKey() && totalReports > 0) {
      try {
        const openai = buildAiClient({ timeout: 60_000 });
        const analysisPrompt = {
          system:
            'You are a QA analyst reviewing bug report metrics. Return ONLY a JSON object: {"patterns": string (≤500 chars)}. Identify patterns: spike in severity, common routes, resolution trends. Be concise.',
          user: JSON.stringify({
            totalReports,
            bySeverity: severityMap,
            byStatus: statusMap,
            byPriority: priorityMap,
            topRoutes: topRoutes.slice(0, 5),
            avgResolutionHours,
            trendDirection,
            dateRange: { from: from.toISOString(), to: to.toISOString() },
          }),
        };

        const t0 = Date.now();
        const response = await openai.chat.completions.create({
          model: env.AI_MODEL,
          messages: [
            { role: 'system', content: analysisPrompt.system },
            { role: 'user', content: analysisPrompt.user },
          ],
          max_completion_tokens: 300,
          temperature: 0.3,
          response_format: { type: 'json_object' },
        });

        const raw = response.choices[0]?.message?.content?.trim() ?? '{}';
        try {
          const parsed = JSON.parse(raw) as { patterns?: string };
          patterns = parsed.patterns?.trim() ?? '';
        } catch {
          patterns = '';
        }

        // Log AI call.
        await prisma.ai_prompt_log
          .create({
            data: {
              userId: requestedBy,
              feature: 'bug-report-analytics',
              surface: 'web',
              model: env.AI_MODEL,
              inputTokens: Math.ceil(analysisPrompt.user.length / 4),
              outputTokens: Math.ceil(patterns.length / 4),
              durationMs: Date.now() - t0,
              status: 'ok',
            },
          })
          .catch((err: unknown) =>
            logger.warn({ err }, 'bug-report-analytics: ai_prompt_log insert failed'),
          );
      } catch (err) {
        logger.warn({ err }, 'bug-report-analytics: LLM pattern analysis failed');
      }
    }

    await job.updateProgress(80);

    const result: AnalyticsResult = {
      totalReports,
      bySeverity: severityMap,
      byStatus: statusMap,
      byPriority: priorityMap,
      topRoutes,
      avgResolutionHours,
      trendDirection,
      patterns,
    };

    await prisma.bug_report_analytics_cache.create({
      data: {
        generatedAt: new Date(),
        data: result as any,
        expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
      },
    });

    await job.updateProgress(100);

    logger.info(
      { jobId: job.id, totalReports, trendDirection },
      'bug-report-analytics: done',
    );

    return result;
  },
  { connection: redis, concurrency: 1 },
);

bugReportAnalyticsWorker.on('failed', (job, err) => {
  logger.error({ err, jobId: job?.id }, 'bug-report-analytics job failed');
});
