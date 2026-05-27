// GA10 Bug Reporter AI — worker job.
//
// For each newly-submitted bug report:
//   1. Embed `title + "\n" + description` with OpenAI text-embedding-3-small (1536 dims).
//   2. Search the last 90 days of non-duplicate bug_report rows via pgvector
//      cosine distance. If any neighbour clears 0.90 similarity, mark the
//      new report as `duplicate_of` and close it.
//   3. Otherwise compute a priority bucket:
//        - severity weight (low=1, medium=2, high=3)
//        - +1 if the reporter has the 'admin' role
//        - +0.5 if submitted during non-business hours (20:00–08:00 UTC)
//        - +1 if the `pageUrl` route has a 5xx rate > 5% in the last 24h
//        - +1 if ≥2 reports share that route in the last 7 days
//      Map: ≤1 low | 2 medium | 3 high | ≥4 critical.
//   4. Classify the pageUrl into a feature name via LLM.
//   5. Check for trend alerts: ≥3 reports on the same path in 24h.
//   6. Persist embedding + priority + duplicate_of + feature in one raw UPDATE.
//   7. Log the OpenAI calls to `ai_prompt_log`.
//
// Budget gating is intentionally NOT performed here — consistent with the
// other worker embedding jobs (embed-beneficiary, embed-library, …). If the
// embed() call fails, the job degrades to priority='medium' default and logs
// a warn rather than throwing.
import { Worker } from 'bullmq';
import { Prisma } from '@prisma/client';
import { redis } from '../redis';
import { prisma } from '../prisma';
import { logger } from '../logger';
import { env } from '../env';
import { embed, fmtVector } from '../ai/embedding';
import { complete as llmComplete } from '../ai/llm';
import { buildAiClient, hasAiKey } from '../ai/openai-client';
import { hub } from '../ws/hub';

interface BugReportAiJobData {
  bugReportId: string;
}

const SIMILARITY_THRESHOLD = 0.9;
const ROUTE_ERROR_RATE_THRESHOLD = 0.05; // 5%
const RECURRENCE_THRESHOLD = 2;
const TREND_ALERT_THRESHOLD = 3;

type Severity = 'low' | 'medium' | 'high';
type Priority = 'low' | 'medium' | 'high' | 'critical';

function severityWeight(severity: string): number {
  switch (severity) {
    case 'high':
      return 3;
    case 'medium':
      return 2;
    case 'low':
      return 1;
    default:
      return 2;
  }
}

function scoreToPriority(score: number): Priority {
  if (score >= 4) return 'critical';
  if (score === 3) return 'high';
  if (score === 2) return 'medium';
  return 'low';
}

// Extract the path portion of a URL for log lookups + recurrence matching.
// Falls back to the raw string if URL parsing fails.
function extractPath(pageUrl: string | null | undefined): string | null {
  if (!pageUrl) return null;
  try {
    const u = new URL(pageUrl);
    return u.pathname || null;
  } catch {
    return pageUrl;
  }
}

async function computeRouteBoost(path: string): Promise<number> {
  const rows = await prisma.$queryRaw<{ total: bigint; errors: bigint }[]>(Prisma.sql`
    SELECT
      COUNT(*) FILTER (WHERE status_code >= 500) AS errors,
      COUNT(*) AS total
    FROM system_log
    WHERE endpoint = ${path}
      AND created_at > NOW() - INTERVAL '24 hours'
  `);
  const total = Number(rows[0]?.total ?? 0n);
  const errors = Number(rows[0]?.errors ?? 0n);
  if (total < 5) return 0;
  const rate = errors / total;
  return rate > ROUTE_ERROR_RATE_THRESHOLD ? 1 : 0;
}

async function computeRecurrenceBoost(bugReportId: string, path: string): Promise<number> {
  const rows = await prisma.$queryRaw<{ count: bigint }[]>(Prisma.sql`
    SELECT COUNT(*) AS count
    FROM bug_report
    WHERE id <> ${bugReportId}
      AND page_url LIKE ${`%${path}`}
      AND created_at > NOW() - INTERVAL '7 days'
  `);
  const count = Number(rows[0]?.count ?? 0n);
  return count >= RECURRENCE_THRESHOLD ? 1 : 0;
}

interface DupRow {
  id: string;
  sim: number;
}

async function findDuplicate(bugReportId: string, vectorStr: string): Promise<DupRow | null> {
  const rows = await prisma.$queryRaw<DupRow[]>(Prisma.sql`
    SELECT
      id,
      1 - (embedding <=> ${vectorStr}::vector) AS sim
    FROM bug_report
    WHERE id <> ${bugReportId}
      AND duplicate_of IS NULL
      AND embedding IS NOT NULL
      AND created_at > NOW() - INTERVAL '90 days'
    ORDER BY embedding <=> ${vectorStr}::vector ASC
    LIMIT 1
  `);
  const top = rows[0];
  if (!top) return null;
  const sim = typeof top.sim === 'number' ? top.sim : Number(top.sim);
  return { id: top.id, sim };
}

async function logAiCall(opts: {
  userId: string;
  feature: string;
  inputChars: number;
  durationMs: number;
  status: 'ok' | 'error';
  outputTokens?: number;
}): Promise<void> {
  const inputTokens = Math.ceil(opts.inputChars / 4);
  await prisma.ai_prompt_log
    .create({
      data: {
        userId: opts.userId,
        feature: opts.feature,
        surface: 'web',
        model: opts.feature === 'bug-report-classify' ? env.AI_MODEL : env.AI_EMBEDDING_MODEL,
        inputTokens,
        outputTokens: opts.outputTokens ?? 0,
        durationMs: opts.durationMs,
        status: opts.status,
      },
    })
    .catch((err: unknown) =>
      logger.warn({ err }, 'bug-report-ai: ai_prompt_log insert failed'),
    );
}

async function classifyFeature(pageUrl: string | null | undefined): Promise<string | null> {
  if (!pageUrl || !hasAiKey()) return null;
  const t0 = Date.now();
  try {
    const text = await llmComplete({
      system: 'You classify a web page URL into a short, human-readable feature name (≤50 chars). Return JSON: {"feature": string}. Use the path to infer the feature. Examples: "/admin/bug-reports" → "Bug Reports Admin", "/dashboard" → "Dashboard", "/beneficiaries/123" → "Beneficiary Profile", "/form-engine/builder" → "Form Builder". If unsure, use the first meaningful path segment.',
      user: `URL: ${pageUrl}`,
      json: true,
      maxTokens: 60,
    });
    const parsed = JSON.parse(text.trim()) as { feature?: string };
    const feature = parsed.feature?.trim() ?? null;
    await logAiCall({
      userId: 'system',
      feature: 'bug-report-classify',
      inputChars: pageUrl.length,
      durationMs: Date.now() - t0,
      status: 'ok',
      outputTokens: feature ? Math.ceil(feature.length / 4) : 0,
    });
    return feature;
  } catch (err) {
    logger.warn({ err, pageUrl }, 'bug-report-ai: feature classification failed');
    await logAiCall({
      userId: 'system',
      feature: 'bug-report-classify',
      inputChars: pageUrl.length,
      durationMs: Date.now() - t0,
      status: 'error',
    });
    return null;
  }
}

export const bugReportAiWorker = new Worker<BugReportAiJobData>(
  'bug-report-ai',
  async (job) => {
    const { bugReportId } = job.data;

    const report = await prisma.bug_report.findUnique({
      where: { id: bugReportId },
      select: {
        id: true,
        userId: true,
        title: true,
        description: true,
        severity: true,
        pageUrl: true,
        status: true,
        duplicateOf: true,
        priority: true,
        createdAt: true,
      },
    });
    if (!report) {
      logger.warn({ bugReportId }, 'bug-report-ai: report not found, skipping');
      return;
    }
    if (report.duplicateOf) {
      logger.info({ bugReportId }, 'bug-report-ai: already marked duplicate, skipping');
      return;
    }

    await job.updateProgress(5);

    // 1. Embed title + description for richer semantic matching.
    const embedText = `${report.title}\n${report.description}`;
    let vector: number[] | null = null;
    const t0 = Date.now();
    try {
      vector = await embed(embedText);
    } catch (err) {
      logger.warn({ err, bugReportId }, 'bug-report-ai: embed failed, defaulting priority');
      await logAiCall({
        userId: report.userId,
        feature: 'bug-report-ai',
        inputChars: embedText.length,
        durationMs: Date.now() - t0,
        status: 'error',
      });
      await prisma.bug_report.update({
        where: { id: bugReportId },
        data: { priority: 'medium' },
      });
      return;
    }

    await logAiCall({
      userId: report.userId,
      feature: 'bug-report-ai',
      inputChars: embedText.length,
      durationMs: Date.now() - t0,
      status: 'ok',
    });

    const vectorStr = fmtVector(vector);
    await job.updateProgress(30);

    // 2. Persist embedding immediately.
    await prisma.$executeRaw(Prisma.sql`
      UPDATE bug_report
      SET embedding = ${vectorStr}::vector
      WHERE id = ${bugReportId}
    `);

    // 3. Dup check.
    const candidate = await findDuplicate(bugReportId, vectorStr);
    if (candidate && candidate.sim >= SIMILARITY_THRESHOLD) {
      await prisma.bug_report.update({
        where: { id: bugReportId },
        data: {
          duplicateOf: candidate.id,
          status: 'closed',
          priority: report.priority ?? 'medium',
        },
      });
      await job.updateProgress(100);
      logger.info(
        { jobId: job.id, bugReportId, duplicateOf: candidate.id, sim: candidate.sim },
        'bug-report-ai: marked as duplicate',
      );
      return;
    }

    await job.updateProgress(55);

    // 4. User role boost — check if reporter is admin.
    const adminRoleMapping = await prisma.role_mapping.findFirst({
      where: {
        userId: report.userId,
        softDelete: false,
        status: true,
        role: { name: 'admin', softDelete: false },
      },
    });
    const adminBoost = adminRoleMapping ? 1 : 0;

    // 5. Time-of-day boost — non-business hours (20:00–08:00 UTC).
    const hour = new Date(report.createdAt).getUTCHours();
    const timeBoost = (hour >= 20 || hour < 8) ? 0.5 : 0;

    // 6. Priority scoring.
    const path = extractPath(report.pageUrl);
    let routeBoost = 0;
    let recurrenceBoost = 0;
    if (path) {
      [routeBoost, recurrenceBoost] = await Promise.all([
        computeRouteBoost(path),
        computeRecurrenceBoost(bugReportId, path),
      ]);
    }
    const score =
      severityWeight(report.severity) +
      adminBoost +
      timeBoost +
      routeBoost +
      recurrenceBoost;
    const priority = scoreToPriority(score);

    // 7. Feature classification from pageUrl (fire-and-forget, don't block).
    const featurePromise = classifyFeature(report.pageUrl);

    await job.updateProgress(75);

    // 8. Persist priority.
    await prisma.bug_report.update({
      where: { id: bugReportId },
      data: { priority },
    });

    // 9. Trend alert check — ≥3 reports on same path in 24h.
    if (path) {
      const trendCount = await prisma.$queryRaw<{ count: bigint }[]>(Prisma.sql`
        SELECT COUNT(*) AS count
        FROM bug_report
        WHERE duplicate_of IS NULL
          AND page_url LIKE ${`%${path}`}
          AND created_at > NOW() - INTERVAL '24 hours'
      `);
      const count = Number(trendCount[0]?.count ?? 0n);
      if (count >= TREND_ALERT_THRESHOLD) {
        const existingAlert = await prisma.alert.findFirst({
          where: {
            title: { contains: `Trend alert: ${path}` },
            createdAt: { gte: new Date(Date.now() - 24 * 60 * 60 * 1000) },
          },
          select: { id: true },
        });
        if (!existingAlert) {
          const alert = await prisma.alert.create({
            data: {
              userId: report.userId,
              title: `Trend alert: ${path}`,
              content: `${count} bug reports submitted for path \`${path}\` in the last 24 hours.`,
              priority: 3,
              type: 1,
              sent: false,
              recipients: {
                create: [{ recipientType: 'all' }],
              },
            },
            select: { id: true },
          });

          const adminUsers = await prisma.role_mapping.findMany({
            where: {
              softDelete: false,
              status: true,
              role: { name: 'admin', softDelete: false },
            },
            select: { userId: true },
          });
          const uniqueUserIds = [...new Set(adminUsers.map((r) => r.userId).filter((id: string | null): id is string => id !== null))];
          if (uniqueUserIds.length > 0) {
            await prisma.alert_user.createMany({
              data: uniqueUserIds.map((userId) => ({ alertId: alert.id, userId })),
              skipDuplicates: true,
            });
            for (const userId of uniqueUserIds) {
              hub.emit(`user:${userId}`, 'alert:new', {
                alertId: alert.id,
                title: `Trend alert: ${path}`,
                content: `${count} bug reports for path \`${path}\` in 24h.`,
                priority: 3,
              });
            }
          }

          logger.info(
            { path, count, alertId: alert.id },
            'bug-report-ai: trend alert created',
          );
        }
      }
    }

    // 10. Wait for feature classification and persist if available.
    const feature = await featurePromise;
    if (feature) {
      await prisma.bug_report
        .update({
          where: { id: bugReportId },
          data: { answers: { ...(report as unknown as { answers?: Record<string, unknown> }).answers, feature } },
        })
        .catch((err: unknown) =>
          logger.warn({ err, bugReportId }, 'bug-report-ai: feature persist failed'),
        );
    }

    await job.updateProgress(100);
    logger.info(
      {
        jobId: job.id,
        bugReportId,
        priority,
        score,
        severity: report.severity as Severity,
        adminBoost,
        timeBoost,
        routeBoost,
        recurrenceBoost,
        feature,
      },
      'bug-report-ai: done',
    );
  },
  { connection: redis, concurrency: 2 },
);

bugReportAiWorker.on('failed', (job, err) => {
  logger.error(
    { err, jobId: job?.id, data: job?.data },
    'bug-report-ai: job failed',
  );
});
