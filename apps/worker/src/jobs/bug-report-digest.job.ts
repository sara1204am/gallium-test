// Weekly bug report digest — NOT a BullMQ job.
// Runs via toad-scheduler. Queries bug_report stats for the last 7 days
// and sends an HTML email to admins (or configurable list).
//
// Skips silently if SMTP is not configured (env SMTP_HOST guard).
import { Prisma } from '@prisma/client';
import { prisma } from '../prisma';
import { logger } from '../logger';
import { env } from '../env';
import nodemailer from 'nodemailer';
import { buildDigestEmailHtml } from '../templates/bug-report-digest-email';

interface DigestStats {
  weekLabel: string;
  totalOpened: number;
  totalResolved: number;
  currentlyOpen: number;
  bySeverity: Record<string, number>;
  byPriority: Record<string, number>;
  topRoutes: Array<{ path: string; count: number }>;
}

function extractPathShort(pageUrl: string | null): string {
  if (!pageUrl) return '(unknown)';
  try {
    const u = new URL(pageUrl);
    return u.pathname || '(unknown)';
  } catch {
    return pageUrl;
  }
}

function getIsoWeek(date: Date): string {
  const d = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  const dayNum = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil(((d.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
  return `${d.getUTCFullYear()}-W${String(weekNo).padStart(2, '0')}`;
}

async function gatherStats(from: Date, to: Date): Promise<DigestStats> {
  const [totalOpened, totalResolved, currentlyOpen, bySeverity, byPriority, topRouteRows] =
    await Promise.all([
      prisma.bug_report.count({
        where: { createdAt: { gte: from, lte: to } },
      }),
      prisma.bug_report.count({
        where: {
          status: 'closed',
          updatedAt: { gte: from, lte: to },
        },
      }),
      prisma.bug_report.count({
        where: { status: 'open', duplicateOf: null },
      }),
      prisma.bug_report.groupBy({
        by: ['severity'],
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
    ]);

  const severityMap: Record<string, number> = {};
  for (const s of bySeverity) severityMap[s.severity] = s._count._all;

  const priorityMap: Record<string, number> = {};
  for (const p of byPriority) {
    if (p.priority) priorityMap[p.priority] = p._count._all;
  }

  const topRoutes = topRouteRows.map((r) => ({
    path: extractPathShort(r.path),
    count: Number(r.count ?? 0n),
  }));

  return {
    weekLabel: getIsoWeek(from),
    totalOpened,
    totalResolved,
    currentlyOpen,
    bySeverity: severityMap,
    byPriority: priorityMap,
    topRoutes,
  };
}

export async function runBugReportDigest(): Promise<void> {
  if (!env.SMTP_HOST || env.SMTP_HOST === 'localhost') {
    logger.info('bug-report-digest: SMTP not configured, skipping');
    return;
  }

  const now = new Date();
  const from = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);

  let stats: DigestStats;
  try {
    stats = await gatherStats(from, now);
  } catch (err) {
    logger.warn({ err }, 'bug-report-digest: stats gathering failed');
    return;
  }

  const html = buildDigestEmailHtml(stats);

  const transporter = nodemailer.createTransport({
    host: env.SMTP_HOST,
    port: env.SMTP_PORT,
    secure: false,
    auth: env.SMTP_USER ? { user: env.SMTP_USER, pass: env.SMTP_PASS } : undefined,
  });

  // Resolve admin recipients.
  const adminRoleMappings = await prisma.role_mapping.findMany({
    where: {
      softDelete: false,
      status: true,
      role: { name: 'admin', softDelete: false },
    },
    include: {
      user: { select: { email: true, firstName: true } },
    },
  });

  const recipients = [...new Set(
    adminRoleMappings
      .map((rm) => rm.user?.email)
      .filter((email): email is string => !!email && email.length > 0),
  )];

  if (recipients.length === 0) {
    logger.warn('bug-report-digest: no admin recipients found');
    return;
  }

  const subject = `[Gallium] Resumen semanal de bugs — semana ${stats.weekLabel}`;

  try {
    await transporter.sendMail({
      from: env.SMTP_FROM,
      to: recipients.join(','),
      subject,
      html,
    });
    logger.info(
      { recipients: recipients.length, week: stats.weekLabel },
      'bug-report-digest: email sent',
    );
  } catch (err) {
    logger.error({ err }, 'bug-report-digest: failed to send email');
  }
}
