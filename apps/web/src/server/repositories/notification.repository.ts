import type { PrismaClient } from '@prisma/client';

const SELECT = {
  id: true,
  userId: true,
  title: true,
  body: true,
  type: true,
  link: true,
  read: true,
  createdAt: true,
  readAt: true,
} as const;

export interface ListNotificationsOpts {
  userId: string;
  unreadOnly?: boolean;
  limit: number;
  cursor?: string;
}

export async function listNotifications(prisma: PrismaClient, opts: ListNotificationsOpts) {
  const where = {
    userId: opts.userId,
    ...(opts.unreadOnly ? { read: false } : {}),
  };
  const [items, total, unreadCount] = await prisma.$transaction([
    prisma.notification.findMany({
      where: {
        ...where,
        ...(opts.cursor ? { id: { lt: opts.cursor } } : {}),
      },
      select: SELECT,
      orderBy: { createdAt: 'desc' },
      take: opts.limit,
    }),
    prisma.notification.count({ where }),
    prisma.notification.count({ where: { userId: opts.userId, read: false } }),
  ]);
  return { items, total, unreadCount };
}

export async function countUnread(prisma: PrismaClient, userId: string) {
  return prisma.notification.count({ where: { userId, read: false } });
}

export async function markRead(prisma: PrismaClient, id: string, userId: string) {
  return prisma.notification.updateMany({
    where: { id, userId },
    data: { read: true, readAt: new Date() },
  });
}

export async function markAllRead(prisma: PrismaClient, userId: string) {
  return prisma.notification.updateMany({
    where: { userId, read: false },
    data: { read: true, readAt: new Date() },
  });
}

export interface CreateNotificationInput {
  userId: string;
  title: string;
  body: string;
  type?: number;
  link?: string;
}

export async function createNotification(prisma: PrismaClient, input: CreateNotificationInput) {
  return prisma.notification.create({
    data: {
      userId: input.userId,
      title: input.title,
      body: input.body,
      type: input.type ?? 1,
      link: input.link ?? null,
    },
    select: SELECT,
  });
}
