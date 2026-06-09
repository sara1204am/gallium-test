// Portal notifications repository — all queries are scoped by beneficiaryId
// (cross-tenant guard). Functions take a PrismaClient as first arg so they
// work inside transactions.
import type { PrismaClient } from '@prisma/client';

export interface NotificationRow {
  id: string;
  type: string;
  title: string;
  body: string | null;
  link: string | null;
  readAt: Date | null;
  createdAt: Date;
}

export interface ListNotificationsOptions {
  page?: number;
  limit?: number;
  unreadOnly?: boolean;
}

export async function listNotifications(
  prisma: PrismaClient,
  beneficiaryId: string,
  { page = 1, limit = 20, unreadOnly = false }: ListNotificationsOptions = {},
): Promise<NotificationRow[]> {
  const skip = (page - 1) * limit;
  return prisma.portal_notification.findMany({
    where: {
      beneficiaryId,
      ...(unreadOnly ? { readAt: null } : {}),
    },
    select: {
      id: true,
      type: true,
      title: true,
      body: true,
      link: true,
      readAt: true,
      createdAt: true,
    },
    orderBy: { createdAt: 'desc' },
    skip,
    take: limit,
  });
}

export async function countUnread(
  prisma: PrismaClient,
  beneficiaryId: string,
): Promise<number> {
  return prisma.portal_notification.count({
    where: { beneficiaryId, readAt: null },
  });
}

/** Mark a single notification as read. The beneficiaryId guard ensures a
 *  portal session cannot mark another beneficiary's notification as read. */
export async function markRead(
  prisma: PrismaClient,
  notificationId: string,
  beneficiaryId: string,
): Promise<void> {
  await prisma.portal_notification.updateMany({
    where: { id: notificationId, beneficiaryId, readAt: null },
    data: { readAt: new Date() },
  });
}

export async function markAllRead(
  prisma: PrismaClient,
  beneficiaryId: string,
): Promise<void> {
  await prisma.portal_notification.updateMany({
    where: { beneficiaryId, readAt: null },
    data: { readAt: new Date() },
  });
}
