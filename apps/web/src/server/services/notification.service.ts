import type { RequestContext } from '../http/context';
import { NotFoundError } from '../http/errors';
import {
  countUnread,
  createNotification,
  listNotifications,
  markAllRead,
  markRead,
  type CreateNotificationInput,
} from '../repositories/notification.repository';

export interface NotificationDto {
  id: string;
  userId: string;
  title: string;
  body: string;
  type: number;
  link: string | null;
  read: boolean;
  createdAt: string;
  readAt: string | null;
}

type RawItem = Awaited<ReturnType<typeof listNotifications>>['items'][number];

function toDto(row: RawItem): NotificationDto {
  return {
    id: row.id,
    userId: row.userId,
    title: row.title,
    body: row.body,
    type: row.type,
    link: row.link ?? null,
    read: row.read,
    createdAt: row.createdAt.toISOString(),
    readAt: row.readAt?.toISOString() ?? null,
  };
}

export async function listNotificationsService(
  ctx: RequestContext,
  userId: string,
  opts: { unreadOnly?: boolean; limit: number; cursor?: string },
) {
  const r = await listNotifications(ctx.prisma, { userId, ...opts });
  return { items: r.items.map(toDto), total: r.total, unreadCount: r.unreadCount };
}

export async function getUnreadCountService(ctx: RequestContext, userId: string) {
  const count = await countUnread(ctx.prisma, userId);
  return { count };
}

export async function markReadService(ctx: RequestContext, userId: string, id: string) {
  const result = await markRead(ctx.prisma, id, userId);
  if (result.count === 0) throw new NotFoundError('notification_not_found');
  return { id };
}

export async function markAllReadService(ctx: RequestContext, userId: string) {
  const result = await markAllRead(ctx.prisma, userId);
  return { updated: result.count };
}

export async function createNotificationService(
  ctx: RequestContext,
  input: CreateNotificationInput,
): Promise<NotificationDto> {
  const row = await createNotification(ctx.prisma, input);
  return toDto(row);
}
