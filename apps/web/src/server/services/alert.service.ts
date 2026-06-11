// Alert business logic. Route handlers enforce the `alert:*` permission (see
// app/api/admin/alerts/_helpers.ts); this layer owns DTO mapping, the atomic
// send-claim, and the batched fan-out to the notification + email queues.
import { randomUUID } from 'node:crypto';
import type {
  AlertRow,
  AlertRecipientType,
  AlertTemplateRow,
  AlertRecipientInput,
} from '@ga10/shared';
import type { RequestContext } from '../http/context';
import { BadRequestError, NotFoundError } from '../http/errors';
import { notificationQueue } from '../queues/notification.queue';
import { emailQueue } from '../queues/email.queue';
import * as repo from '../repositories/alert.repository';
import type { AlertDetailRow, AlertListRow } from '../repositories/alert.repository';
import type {
  AlertCreateDto,
  AlertEditDto,
  AlertListQueryDto,
} from '../http/schemas/alert';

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

// ─── DTO mapping ─────────────────────────────────────────────────────────────
function mapAlert(row: AlertListRow | AlertDetailRow): AlertRow {
  const alertUsers = 'alertUsers' in row && row.alertUsers
    ? row.alertUsers.map((u) => ({
        userId: u.userId,
        readAt: u.readAt ? u.readAt.toISOString() : null,
        user: u.user
          ? { firstName: u.user.firstName, lastName: u.user.lastName, email: u.user.email ?? '' }
          : undefined,
      }))
    : [];
  return {
    id: row.id,
    createdAt: row.createdAt.toISOString(),
    userId: row.userId,
    title: row.title,
    content: row.content,
    type: row.type,
    priority: row.priority,
    scheduledAt: row.scheduledAt ? row.scheduledAt.toISOString() : null,
    sent: row.sent,
    softDelete: row.softDelete,
    createdBy: row.createdBy
      ? {
          id: row.createdBy.id,
          firstName: row.createdBy.firstName,
          lastName: row.createdBy.lastName,
          email: row.createdBy.email ?? '',
        }
      : null,
    recipients: row.recipients.map((r) => ({
      recipientType: r.recipientType as AlertRecipientType,
      recipientId: r.recipientId,
    })),
    alertUsers,
  };
}

function toRecipientRows(recipients: AlertRecipientInput[]) {
  return recipients.map((r) => ({ recipientType: r.type, recipientId: r.type === 'all' ? null : (r.id ?? null) }));
}

// ─── Reads ───────────────────────────────────────────────────────────────────
export async function listAlertsService(
  ctx: RequestContext,
  filters: AlertListQueryDto,
): Promise<{ rows: AlertRow[]; nextCursor: string | null }> {
  const { rows, nextCursor } = await repo.listAlerts(ctx.prisma, filters);
  return { rows: rows.map(mapAlert), nextCursor };
}

export async function getAlertService(ctx: RequestContext, id: string): Promise<AlertRow> {
  const row = await repo.findAlertById(ctx.prisma, id);
  if (!row) throw new NotFoundError('alert_not_found');
  return mapAlert(row);
}

export async function listAlertTemplatesService(ctx: RequestContext): Promise<AlertTemplateRow[]> {
  return repo.listAlertTemplates(ctx.prisma);
}

// ─── Writes ──────────────────────────────────────────────────────────────────
export async function createAlertService(ctx: RequestContext, input: AlertCreateDto, userId: string): Promise<AlertRow> {
  const row = await repo.createAlert(ctx.prisma, {
    id: randomUUID(),
    userId,
    title: input.title,
    content: input.content,
    type: input.type,
    priority: input.priority,
    scheduledAt: input.scheduledAt ? new Date(input.scheduledAt) : null,
    entityModel: input.entityModel ?? null,
    entityId: input.entityId ?? null,
    recipients: toRecipientRows(input.recipients),
  });
  return mapAlert(row);
}

export async function updateAlertService(ctx: RequestContext, id: string, input: AlertEditDto): Promise<AlertRow> {
  const existing = await repo.findAlertById(ctx.prisma, id);
  if (!existing) throw new NotFoundError('alert_not_found');
  if (existing.sent) throw new BadRequestError('cannot_edit_sent_alert');
  const row = await repo.updateAlert(ctx.prisma, id, {
    title: input.title,
    content: input.content,
    type: input.type,
    priority: input.priority,
    scheduledAt: input.scheduledAt === undefined ? undefined : input.scheduledAt ? new Date(input.scheduledAt) : null,
    recipients: input.recipients ? toRecipientRows(input.recipients) : undefined,
  });
  return mapAlert(row);
}

export async function deleteAlertService(ctx: RequestContext, id: string): Promise<{ ok: true }> {
  const count = await repo.softDeleteAlert(ctx.prisma, id);
  if (count === 0) throw new NotFoundError('alert_not_found');
  return { ok: true };
}

export async function deleteAlertsService(ctx: RequestContext, ids: string[]): Promise<{ ok: true; deleted: number }> {
  const deleted = await repo.softDeleteAlerts(ctx.prisma, ids);
  return { ok: true, deleted };
}

export async function markReadService(ctx: RequestContext, id: string, userId: string): Promise<{ ok: true }> {
  await repo.markAlertRead(ctx.prisma, id, userId);
  return { ok: true };
}

export async function markAlertsReadService(ctx: RequestContext, ids: string[], userId: string): Promise<{ ok: true }> {
  await repo.markAlertsRead(ctx.prisma, ids, userId);
  return { ok: true };
}

// ─── Send (atomic claim + batched, isolated fan-out) ─────────────────────────
async function resolveRecipientUserIds(
  ctx: RequestContext,
  recipients: AlertDetailRow['recipients'],
): Promise<string[]> {
  if (recipients.some((r) => r.recipientType === 'all')) {
    return repo.getAllActiveUserIds(ctx.prisma);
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
  const [fromRoles, fromOffices, fromUsers] = await Promise.all([
    repo.getUserIdsForRoles(ctx.prisma, roleIds),
    repo.getUserIdsForOffices(ctx.prisma, officeIds),
    repo.getActiveUserIds(ctx.prisma, userIds),
  ]);
  return [...new Set([...fromRoles, ...fromOffices, ...fromUsers])];
}

export async function sendAlertService(ctx: RequestContext, id: string): Promise<AlertRow> {
  const alert = await repo.findAlertById(ctx.prisma, id);
  if (!alert) throw new NotFoundError('alert_not_found');
  if (alert.sent) throw new BadRequestError('alert_already_sent');

  // Atomic claim — the loser of a race (count 0) bails out before fan-out.
  const claimed = await repo.tryMarkAlertSent(ctx.prisma, id);
  if (claimed === 0) throw new BadRequestError('alert_already_sent');

  const userIds = await resolveRecipientUserIds(ctx, alert.recipients);
  const users = await repo.getUsersByIds(ctx.prisma, userIds);
  const link = `/admin/alerts/${id}`;
  const htmlBody = `<p>${escapeHtml(alert.content).replace(/\n/g, '<br>')}</p>`;

  let delivered = 0;
  let failed = 0;
  for (let i = 0; i < users.length; i += BATCH_SIZE) {
    const batch = users.slice(i, i + BATCH_SIZE);
    const results = await Promise.allSettled(
      batch.map(async (u) => {
        await repo.upsertAlertUser(ctx.prisma, id, u.id, null);
        await notificationQueue.add('send', {
          userId: u.id,
          title: alert.title,
          body: alert.content,
          type: alert.type,
          priority: alert.priority,
          link,
        });
        if (u.email) {
          await emailQueue.add('send', {
            to: u.email,
            subject: alert.title,
            text: alert.content,
            html: htmlBody,
          });
        }
      }),
    );
    for (const r of results) {
      if (r.status === 'fulfilled') delivered++;
      else {
        failed++;
        ctx.logger.warn({ err: r.reason, alertId: id }, 'alert fan-out: recipient failed');
      }
    }
    if (i + BATCH_SIZE < users.length) await delay(BATCH_DELAY_MS);
  }
  ctx.logger.info({ alertId: id, recipients: users.length, delivered, failed }, 'alert sent');

  const sent = await repo.findAlertById(ctx.prisma, id);
  return mapAlert(sent ?? alert);
}
