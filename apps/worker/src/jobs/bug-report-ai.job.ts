// bug-report-ai worker — embeds (title + description), detects duplicates via
// pgvector cosine similarity, computes priority with multi-signal heuristic,
// and emits a trend alert when 3+ recent reports share the same route.
import { Worker } from 'bullmq';
import { Prisma } from '@prisma/client';
import { redis } from '../redis';
import { prisma } from '../prisma';
import { logger } from '../logger';
import { embed, fmtVector } from '../ai/embedding';

interface BugReportAiJobData {
  bugReportId: string;
}

const DUP_THRESHOLD = 0.9;
const TREND_HOURS = 24;
const TREND_COUNT_MEDIUM = 3;
const TREND_COUNT_HIGH = 5;

function nightHourBoost(d: Date): number {
  const h = d.getHours();
  return h >= 20 || h < 8 ? 0.5 : 0;
}

function severityWeight(s: string): number {
  if (s === 'high') return 2;
  if (s === 'medium') return 1;
  return 0;
}

function scoreToPriority(score: number): 'low' | 'medium' | 'high' | 'critical' {
  if (score >= 4) return 'critical';
  if (score >= 3) return 'high';
  if (score >= 2) return 'medium';
  return 'low';
}

function classifyFeature(pageUrl: string | null): string {
  if (!pageUrl) return 'General';
  const lc = pageUrl.toLowerCase();
  if (lc.includes('/forms')) return 'Forms';
  if (lc.includes('/dms') || lc.includes('/documents')) return 'DMS';
  if (lc.includes('/beneficiaries') || lc.includes('/portal')) return 'Beneficiaries';
  if (lc.includes('/library') || lc.includes('/resources')) return 'Library';
  if (lc.includes('/ai')) return 'AI';
  if (lc.includes('/reports')) return 'Reports';
  if (lc.includes('/admin')) return 'Admin Panel';
  return 'General';
}

function extractPathname(url: string | null): string | null {
  if (!url) return null;
  try {
    return new URL(url).pathname;
  } catch {
    return url;
  }
}

interface SimilarRow { id: string; distance: number }

export const bugReportAiWorker = new Worker<BugReportAiJobData>(
  'bug-report-ai',
  async (job) => {
    const { bugReportId } = job.data;
    const row = await prisma.bug_report.findUnique({ where: { id: bugReportId } });
    if (!row) {
      logger.warn({ bugReportId }, 'bug-report-ai: row not found');
      return;
    }

    await job.updateProgress(10);

    const content = `${row.title}\n${row.description}`.trim();
    let vector: number[] = [];
    try {
      vector = await embed(content);
    } catch (err) {
      logger.warn({ err, bugReportId }, 'bug-report-ai: embedding failed; continuing');
    }

    if (vector.length > 0) {
      const vectorStr = fmtVector(vector);
      await prisma.$executeRaw`
        UPDATE bug_report SET embedding = ${vectorStr}::vector
        WHERE id = ${bugReportId}
      `;

      const similar = await prisma.$queryRaw<SimilarRow[]>`
        SELECT id, (embedding <=> ${vectorStr}::vector) AS distance
        FROM bug_report
        WHERE id <> ${bugReportId}
          AND embedding IS NOT NULL
          AND duplicate_of IS NULL
        ORDER BY embedding <=> ${vectorStr}::vector ASC
        LIMIT 1
      `;
      const top = similar[0];
      if (top && 1 - top.distance >= DUP_THRESHOLD) {
        await prisma.bug_report.update({
          where: { id: bugReportId },
          data: { duplicateOf: top.id, status: 'closed' },
        });
        logger.info({ bugReportId, duplicateOf: top.id }, 'bug-report-ai: auto-marked duplicate');
        return;
      }
    }

    await job.updateProgress(40);

    const path = extractPathname(row.pageUrl);
    const since = new Date(Date.now() - 24 * 3600_000);
    const recurrence = path
      ? await prisma.bug_report.count({
          where: { pageUrl: { contains: path }, createdAt: { gte: since }, id: { not: bugReportId } },
        })
      : 0;

    let userRoleBoost = 0;
    try {
      const userRoles = await prisma.role_mapping.findMany({
        where: { userId: row.userId },
        include: { role: true },
      });
      if (userRoles.some((rm) => rm.role?.name === 'admin' || rm.role?.name === 'superadmin')) {
        userRoleBoost = 1;
      }
    } catch (err) {
      logger.warn({ err }, 'bug-report-ai: role lookup failed');
    }

    const score =
      severityWeight(row.severity) +
      (recurrence >= 2 ? 1 : 0) +
      userRoleBoost +
      nightHourBoost(row.createdAt);
    const priority = scoreToPriority(score);

    await prisma.bug_report.update({
      where: { id: bugReportId },
      data: { priority },
    });

    const feature = classifyFeature(row.pageUrl);
    logger.info({ bugReportId, priority, feature, score }, 'bug-report-ai: classified');

    await job.updateProgress(80);

    if (path) {
      const samePathCount = await prisma.bug_report.count({
        where: { pageUrl: { contains: path }, createdAt: { gte: since }, duplicateOf: null },
      });
      if (samePathCount >= TREND_COUNT_MEDIUM) {
        const sev = samePathCount >= TREND_COUNT_HIGH ? 'high' : 'medium';
        try {
          await prisma.notification.createMany({
            data: await getAdminNotificationRows({
              title: `Alerta de tendencia: ${path}`,
              body: `Se han reportado ${samePathCount} bugs en ${path} en las últimas 24 horas (severidad: ${sev}).`,
              link: `/admin/bug-reports?status=open`,
            }),
            skipDuplicates: true,
          });
        } catch (err) {
          logger.warn({ err }, 'bug-report-ai: trend alert dispatch failed');
        }
      }
    }

    await job.updateProgress(100);
  },
  { connection: redis, concurrency: 2 },
);

async function getAdminNotificationRows(input: { title: string; body: string; link: string }) {
  const admins = await prisma.user.findMany({
    where: {
      softDelete: false,
      roleMapping: { some: { role: { name: { in: ['admin', 'superadmin'] } } } },
    },
    select: { id: true },
    take: 200,
  });
  return admins.map((u) => ({
    userId: u.id,
    title: input.title,
    body: input.body,
    link: input.link,
    type: 4,
  }));
}

// Avoid TS unused import warning when Prisma types are tree-shaken.
void Prisma;
