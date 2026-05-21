// GA10 Bug Reporter AI — worker job.
//
// For each newly-submitted bug report:
//   1. Embed `description` with OpenAI text-embedding-3-small (1536 dims).
//   2. Search the last 90 days of non-duplicate bug_report rows via pgvector
//      cosine distance. If any neighbour clears 0.90 similarity, mark the
//      new report as `duplicate_of` and close it.
//   3. Otherwise compute a priority bucket:
//        - severity weight (low=1, medium=2, high=3)
//        - +1 if the `pageUrl` route has a 5xx rate > 5% in the last 24h
//        - +1 if ≥2 reports share that route in the last 7 days
//      Map: ≤1 low | 2 medium | 3 high | ≥4 critical.
//   4. Persist embedding + priority + duplicate_of in one raw UPDATE.
//   5. Log the OpenAI call to `ai_prompt_log`.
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

interface BugReportAiJobData {
  bugReportId: string;
}

const SIMILARITY_THRESHOLD = 0.9;
const ROUTE_ERROR_RATE_THRESHOLD = 0.05; // 5%
const RECURRENCE_THRESHOLD = 2;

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
  // The `endpoint` column in `system_log` stores the request path. Match by
  // exact equality first; logs are middleware-generated so the path is the
  // normalised request URL (no query string).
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
  if (total < 5) return 0; // need a meaningful sample
  const rate = errors / total;
  return rate > ROUTE_ERROR_RATE_THRESHOLD ? 1 : 0;
}

async function computeRecurrenceBoost(bugReportId: string, path: string): Promise<number> {
  // We compare page URLs by stored value; pageUrl in bug_report is the
  // full URL (incl. host), so match `LIKE %path` to catch cross-environment
  // entries. Excludes the current report.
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
  // `sim` is a NUMERIC string in pg-driver outputs in some configs; coerce.
  const sim = typeof top.sim === 'number' ? top.sim : Number(top.sim);
  return { id: top.id, sim };
}

async function logAiCall(opts: {
  userId: string;
  inputChars: number;
  durationMs: number;
  status: 'ok' | 'error';
}): Promise<void> {
  // Token estimation: text-embedding-3-small averages ~4 chars/token; we don't
  // get exact counts from the embeddings API in the current SDK call shape.
  const inputTokens = Math.ceil(opts.inputChars / 4);
  await prisma.ai_prompt_log
    .create({
      data: {
        userId: opts.userId,
        feature: 'bug-report-ai',
        surface: 'web',
        model: env.OPENAI_EMBEDDING_MODEL,
        inputTokens,
        outputTokens: 0,
        durationMs: opts.durationMs,
        status: opts.status,
      },
    })
    .catch((err: unknown) =>
      logger.warn({ err }, 'bug-report-ai: ai_prompt_log insert failed'),
    );
}

export const bugReportAiWorker = new Worker<BugReportAiJobData>(
  'bug-report-ai',
  async (job) => {
    const { bugReportId } = job.data;

    const report = await prisma.bug_report.findUnique({ where: { id: bugReportId } });
    if (!report) {
      logger.warn({ bugReportId }, 'bug-report-ai: report not found, skipping');
      return;
    }
    if (report.duplicateOf) {
      logger.info({ bugReportId }, 'bug-report-ai: already marked duplicate, skipping');
      return;
    }

    await job.updateProgress(10);

    // 1. Embed description. On failure, set the default priority and bail.
    let vector: number[] | null = null;
    const t0 = Date.now();
    try {
      vector = await embed(report.description);
    } catch (err) {
      logger.warn({ err, bugReportId }, 'bug-report-ai: embed failed, defaulting priority');
      await logAiCall({
        userId: report.userId,
        inputChars: report.description.length,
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
      inputChars: report.description.length,
      durationMs: Date.now() - t0,
      status: 'ok',
    });

    const vectorStr = fmtVector(vector);
    await job.updateProgress(40);

    // 2. Persist embedding immediately — even if we later mark this row as a
    //    duplicate, storing the vector lets future reports detect it too.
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

    await job.updateProgress(70);

    // 4. Priority scoring.
    const path = extractPath(report.pageUrl);
    let routeBoost = 0;
    let recurrenceBoost = 0;
    if (path) {
      [routeBoost, recurrenceBoost] = await Promise.all([
        computeRouteBoost(path),
        computeRecurrenceBoost(bugReportId, path),
      ]);
    }
    const score = severityWeight(report.severity) + routeBoost + recurrenceBoost;
    const priority = scoreToPriority(score);

    await prisma.bug_report.update({
      where: { id: bugReportId },
      data: { priority },
    });

    await job.updateProgress(100);
    logger.info(
      {
        jobId: job.id,
        bugReportId,
        priority,
        score,
        severity: report.severity as Severity,
        routeBoost,
        recurrenceBoost,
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
