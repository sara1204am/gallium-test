// Portal notifications service — thin wrapper over the repository.
// Cross-tenant guard: every call pins beneficiaryId from the JWT claims.
import type { RequestContext } from '../http/context';
import {
  listNotifications,
  countUnread,
  markRead,
  markAllRead,
  type ListNotificationsOptions,
  type NotificationRow,
} from '../repositories/portal-notifications.repository';

export interface NotificationDto {
  id: string;
  type: string;
  title: string;
  body: string | null;
  link: string | null;
  readAt: string | null;
  createdAt: string;
}

function toDto(row: NotificationRow): NotificationDto {
  return {
    id: row.id,
    type: row.type,
    title: row.title,
    body: row.body,
    link: row.link,
    readAt: row.readAt?.toISOString() ?? null,
    createdAt: row.createdAt.toISOString(),
  };
}

export async function getNotifications(
  ctx: RequestContext,
  beneficiaryId: string,
  options: ListNotificationsOptions = {},
): Promise<NotificationDto[]> {
  const rows = await listNotifications(ctx.prisma, beneficiaryId, options);
  return rows.map(toDto);
}

export async function getUnreadCount(
  ctx: RequestContext,
  beneficiaryId: string,
): Promise<number> {
  return countUnread(ctx.prisma, beneficiaryId);
}

export async function markNotificationRead(
  ctx: RequestContext,
  notificationId: string,
  beneficiaryId: string,
): Promise<void> {
  await markRead(ctx.prisma, notificationId, beneficiaryId);
}

export async function markAllNotificationsRead(
  ctx: RequestContext,
  beneficiaryId: string,
): Promise<void> {
  await markAllRead(ctx.prisma, beneficiaryId);
}
