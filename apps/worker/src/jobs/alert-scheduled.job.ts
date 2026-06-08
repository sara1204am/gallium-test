// Scheduled-send dispatcher. Picks up alerts whose scheduledAt has passed,
// atomically claims each (sent false→true), resolves recipients to active users
// and fans out to the notification + email queues — mirroring the web
// sendAlertService, but worker-local (no apps/web path-alias dependency, and a
// separate Prisma client per worker.md). No WebSocket / LLM here by design.
import { Queue } from 'bullmq';
import { prisma } from '../prisma';
import { redis } from '../redis';
import { logger } from '../logger';

const notificationQueue = new Queue('notification', { connection: redis });
const emailQueue = new Queue('email', { connection: redis });

const BATCH_SIZE = 50;
const BATCH_DELAY_MS = 100;
const delay = (ms: number) => new Promise((r) => setTimeout(r, ms));

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

async function resolveRecipientUserIds(
  recipients: Array<{ recipientType: string; recipientId: string | null }>,
): Promise<string[]> {
  if (recipients.some((r) => r.recipientType === 'all')) {
    const rows = await prisma.user.findMany({ where: { status: 'active', softDelete: false }, select: { id: true } });
    return rows.map((r) => r.id);
  }
  const roleIds: string[] = [];
  const officeIds: string[] = [];
  const userIds: string[] = [];
  for (const r of recipients) {
    if (!r.recipientId) continue;
    if (r.recipientType === 'role') roleIds.push(r.recipientId);
    else if (r.recipientType === 'office') officeIds.push(r.recipientId);
    else if (r.recipientType === 'user') userIds.push(r.recipientId);
  }
  const [roleRows, officeRows, userRows] = await Promise.all([
    roleIds.length
      ? prisma.role_mapping.findMany({ where: { roleId: { in: roleIds }, status: true, softDelete: false, user: { status: 'active', softDelete: false } }, select: { userId: true } })
      : Promise.resolve([]),
    officeIds.length
      ? prisma.user_office.findMany({ where: { officeId: { in: officeIds }, status: true, softDelete: false, user: { status: 'active', softDelete: false } }, select: { userId: true } })
      : Promise.resolve([]),
    userIds.length
      ? prisma.user.findMany({ where: { id: { in: userIds }, status: 'active', softDelete: false }, select: { id: true } })
      : Promise.resolve([]),
  ]);
  const ids = [
    ...roleRows.map((r) => r.userId),
    ...officeRows.map((r) => r.userId),
    ...userRows.map((r) => r.id),
  ].filter((id): id is string => !!id);
  return [...new Set(ids)];
}

async function dispatchOne(alertId: string): Promise<void> {
  // Atomic claim — only the run that flips sent false→true proceeds.
  const claim = await prisma.alert.updateMany({
    where: { id: alertId, sent: false, softDelete: false, scheduledAt: { not: null, lte: new Date() } },
    data: { sent: true },
  });
  if (claim.count === 0) return;

  const alert = await prisma.alert.findUnique({
    where: { id: alertId },
    select: { id: true, title: true, content: true, type: true, priority: true, recipients: { select: { recipientType: true, recipientId: true } } },
  });
  if (!alert) return;

  const userIds = await resolveRecipientUserIds(alert.recipients);
  const users = await prisma.user.findMany({ where: { id: { in: userIds } }, select: { id: true, email: true } });
  const link = `/admin/alerts/${alert.id}`;
  const html = `<p>${escapeHtml(alert.content).replace(/\n/g, '<br>')}</p>`;

  let failed = 0;
  for (let i = 0; i < users.length; i += BATCH_SIZE) {
    const batch = users.slice(i, i + BATCH_SIZE);
    const results = await Promise.allSettled(
      batch.map(async (u) => {
        await prisma.alert_user.upsert({
          where: { alertId_userId: { alertId: alert.id, userId: u.id } },
          update: {},
          create: { alertId: alert.id, userId: u.id, readAt: null },
        });
        await notificationQueue.add('send', { userId: u.id, title: alert.title, body: alert.content, type: alert.type, priority: alert.priority, link });
        if (u.email) {
          await emailQueue.add('send', { to: u.email, subject: alert.title, text: alert.content, html });
        }
      }),
    );
    failed += results.filter((r) => r.status === 'rejected').length;
    if (i + BATCH_SIZE < users.length) await delay(BATCH_DELAY_MS);
  }
  logger.info({ alertId: alert.id, recipients: users.length, failed }, 'alert-scheduled: dispatched');
}

export async function runScheduledAlerts(): Promise<void> {
  const due = await prisma.alert.findMany({
    where: { sent: false, softDelete: false, scheduledAt: { not: null, lte: new Date() } },
    select: { id: true },
    take: 200,
  });
  if (due.length === 0) return;
  logger.info({ count: due.length }, 'alert-scheduled: dispatching due alerts');
  for (const a of due) {
    try {
      await dispatchOne(a.id);
    } catch (err) {
      logger.warn({ err, alertId: a.id }, 'alert-scheduled: dispatch failed');
    }
  }
}
