// bug-report-digest — runs once a week from the toad-scheduler. Builds an HTML
// digest and dispatches it through the existing `email` BullMQ queue so the
// retry/backoff policy stays consistent with the rest of the worker.
import { Queue } from 'bullmq';
import { redis } from '../redis';
import { prisma } from '../prisma';
import { logger } from '../logger';
import { env } from '../env';
import { renderBugReportDigest } from '../templates/bug-report-digest-email';

const emailQueue = new Queue('email', { connection: redis });

interface EmailJobData {
  to: string;
  subject: string;
  text: string;
  html: string;
}

function isoWeekLabel(d: Date): string {
  const target = new Date(d);
  target.setUTCHours(0, 0, 0, 0);
  target.setUTCDate(target.getUTCDate() + 4 - (target.getUTCDay() || 7));
  const yearStart = new Date(Date.UTC(target.getUTCFullYear(), 0, 1));
  const week = Math.ceil(((target.getTime() - yearStart.getTime()) / 86400_000 + 1) / 7);
  return `${target.getUTCFullYear()}-W${String(week).padStart(2, '0')}`;
}

export async function runBugReportDigest(): Promise<void> {
  if (!env.SMTP_HOST) {
    logger.warn('bug-report-digest: SMTP_HOST unset — skipping');
    return;
  }

  const recipientsEnv = (process.env.BUG_REPORT_DIGEST_EMAILS ?? '').trim();
  let recipients: string[];
  if (recipientsEnv) {
    recipients = recipientsEnv.split(',').map((s) => s.trim()).filter(Boolean);
  } else {
    const admins = await prisma.user.findMany({
      where: {
        softDelete: false,
        roleMapping: { some: { role: { name: { in: ['admin', 'superadmin'] } } } },
        email: { not: null },
      },
      select: { email: true },
      take: 200,
    });
    recipients = admins.map((u) => u.email!).filter(Boolean);
  }
  if (recipients.length === 0) {
    logger.info('bug-report-digest: no recipients — skipping');
    return;
  }

  const now = new Date();
  const weekAgo = new Date(now.getTime() - 7 * 86400_000);
  const [openedThisWeek, resolvedThisWeek, currentlyOpen, bySeverity, byRoute] = await Promise.all([
    prisma.bug_report.count({ where: { createdAt: { gte: weekAgo } } }),
    prisma.bug_report.count({
      where: { status: 'resolved', updatedAt: { gte: weekAgo } },
    }),
    prisma.bug_report.count({ where: { status: 'open' } }),
    prisma.bug_report.groupBy({
      by: ['severity'],
      where: { createdAt: { gte: weekAgo } },
      _count: { _all: true },
    }),
    prisma.bug_report.groupBy({
      by: ['pageUrl'],
      where: { createdAt: { gte: weekAgo } },
      _count: { _all: true },
      orderBy: { _count: { id: 'desc' } },
      take: 3,
    }),
  ]);

  const tpl = renderBugReportDigest({
    weekIso: isoWeekLabel(now),
    openedThisWeek,
    resolvedThisWeek,
    currentlyOpen,
    topRoutes: byRoute.map((r) => ({ pageUrl: r.pageUrl ?? '', count: r._count._all })),
    bySeverity: bySeverity.map((s) => ({ key: s.severity, count: s._count._all })),
  });

  for (const to of recipients) {
    const data: EmailJobData = { to, subject: tpl.subject, text: tpl.text, html: tpl.html };
    await emailQueue.add('email', data);
  }
  logger.info({ count: recipients.length }, 'bug-report-digest: dispatched');
}
