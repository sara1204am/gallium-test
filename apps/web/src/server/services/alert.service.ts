import type { RequestContext } from '../http/context';
import { BadRequestError, ForbiddenError, NotFoundError } from '../http/errors';
import { enforce } from '../auth/acl';
import type { AlertRecipientInput } from '../http/schemas/alert';
import {
  listAlerts,
  findAlertById,
  createAlert,
  markAlertSent,
  softDeleteAlert,
  upsertAlertUser,
  markAlertRead,
  listUserAlerts,
  type AlertRow,
} from '../repositories/alert.repository';
import { notificationQueue } from '../queues/notification.queue';
import { emailQueue } from '../queues/email.queue';

// ─── ACL helpers ──────────────────────────────────────────────────────────────

async function requireAlertRead(ctx: RequestContext): Promise<void> {
  const roles = ctx.user?.roles ?? [];
  if (!(await enforce(roles, 'alert:*', 'read'))) throw new ForbiddenError('forbidden');
}

async function requireAlertWrite(ctx: RequestContext): Promise<void> {
  const roles = ctx.user?.roles ?? [];
  if (!(await enforce(roles, 'alert:*', 'write'))) throw new ForbiddenError('forbidden');
}

// ─── Fan-out helper ───────────────────────────────────────────────────────────
//
// Resolves a mixed list of declared recipients (user | role | office | all)
// into a deduplicated flat array of user IDs.

async function resolveRecipientUserIds(
  ctx: RequestContext,
  recipients: { recipientType: string; recipientId: string | null }[],
): Promise<string[]> {
  const userIdSet = new Set<string>();

  for (const r of recipients) {
    switch (r.recipientType) {
      case 'all': {
        // Broadcast: every active, non-deleted user.
        const users = await ctx.prisma.user.findMany({
          where: { softDelete: false, status: 'active' },
          select: { id: true },
        });
        for (const u of users) userIdSet.add(u.id);
        break;
      }

      case 'user': {
        if (r.recipientId) userIdSet.add(r.recipientId);
        break;
      }

      case 'role': {
        if (!r.recipientId) break;
        // Expand role → users via role_mapping.
        const mappings = await ctx.prisma.role_mapping.findMany({
          where: { roleId: r.recipientId, softDelete: false },
          select: { userId: true },
        });
        for (const m of mappings) { if (m.userId) userIdSet.add(m.userId); }
        break;
      }

      case 'office': {
        if (!r.recipientId) break;
        // Expand office → users via user_office.
        const assignments = await ctx.prisma.user_office.findMany({
          where: { officeId: r.recipientId },
          select: { userId: true },
        });
        for (const a of assignments) { if (a.userId) userIdSet.add(a.userId); }
        break;
      }

      default:
        ctx.logger.warn({ recipientType: r.recipientType }, 'alert.fanout: unknown recipient type');
    }
  }

  return Array.from(userIdSet);
}

// ─── Services ─────────────────────────────────────────────────────────────────

export async function listAlertsService(
  ctx: RequestContext,
  opts: { cursor?: string; limit: number; type?: number; sent?: boolean },
): Promise<{ rows: AlertRow[]; nextCursor: string | null }> {
  await requireAlertRead(ctx);
  return listAlerts(ctx.prisma, opts);
}

export async function getAlertService(ctx: RequestContext, id: string): Promise<AlertRow> {
  await requireAlertRead(ctx);
  const alert = await findAlertById(ctx.prisma, id);
  if (!alert) throw new NotFoundError('alert_not_found');
  return alert;
}

export async function createAlertService(
  ctx: RequestContext,
  data: {
    title:       string;
    content:     string;
    priority:    number;
    type:        number;
    scheduledAt?: string;
    recipients:  AlertRecipientInput[];
  },
): Promise<AlertRow> {
  await requireAlertWrite(ctx);

  const alert = await createAlert(ctx.prisma, {
    userId:      ctx.user?.id ?? '',
    title:       data.title,
    content:     data.content,
    priority:    data.priority,
    type:        data.type,
    scheduledAt: data.scheduledAt ? new Date(data.scheduledAt) : undefined,
    recipients:  data.recipients,
  });

  return alert;
}

export async function sendAlertService(ctx: RequestContext, id: string): Promise<AlertRow> {
  await requireAlertWrite(ctx);

  const alert = await findAlertById(ctx.prisma, id);
  if (!alert) throw new NotFoundError('alert_not_found');
  if (alert.sent) throw new BadRequestError('alert_already_sent');

  // Resolve all declared recipients into a flat deduplicated list of user IDs.
  const userIds = await resolveRecipientUserIds(ctx, alert.recipients);

  if (userIds.length > 0) {
    const users = await ctx.prisma.user.findMany({
      where:  { id: { in: userIds } },
      select: { id: true, email: true },
    });

    await Promise.all(
      users.map(async (u) => {
        await upsertAlertUser(ctx.prisma, id, u.id);
        await notificationQueue.add('alert', {
          userId: u.id,
          title:  alert.title,
          body:   alert.content,
          type:   alert.type,
          link:   `/admin/alerts/${id}`,
        });
        if (u.email) {
          await emailQueue.add('alert', {
            to:      u.email,
            subject: alert.title,
            text:    alert.content,
            html:    `<p>${alert.content.replace(/\n/g, '<br>')}</p>`,
          });
        }
      }),
    );
  }

  await markAlertSent(ctx.prisma, id);
  ctx.logger.info({ alertId: id, recipientCount: userIds.length }, 'alert.sent');

  const updated = await findAlertById(ctx.prisma, id);
  if (!updated) throw new NotFoundError('alert_not_found');
  return updated;
}

export async function deleteAlertService(ctx: RequestContext, id: string): Promise<void> {
  await requireAlertWrite(ctx);
  const alert = await findAlertById(ctx.prisma, id);
  if (!alert) throw new NotFoundError('alert_not_found');
  await softDeleteAlert(ctx.prisma, id);
}

export async function markReadService(ctx: RequestContext, alertId: string): Promise<void> {
  const alert = await findAlertById(ctx.prisma, alertId);
  if (!alert) throw new NotFoundError('alert_not_found');
  await markAlertRead(ctx.prisma, alertId, ctx.user?.id ?? '');
}

export async function listMyAlertsService(
  ctx: RequestContext,
  opts: { unreadOnly?: boolean; limit: number; cursor?: string },
): Promise<{ rows: AlertRow[]; nextCursor: string | null }> {
  return listUserAlerts(ctx.prisma, ctx.user?.id ?? '', opts);
}
