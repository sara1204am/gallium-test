/**
 * translation_notification repository — Phase 2.
 *
 * Latest-N feed for the notifications bell. Mutations are simple enough to
 * inline in the service.
 */
import type { Prisma, PrismaClient, TranslationNotificationType } from '@prisma/client';

export type Tx = PrismaClient | Prisma.TransactionClient;

export function list(tx: Tx, limit = 20) {
  return tx.translation_notification.findMany({
    orderBy: { createdAt: 'desc' },
    take: limit,
  });
}

export function unreadCount(tx: Tx) {
  return tx.translation_notification.count({ where: { isRead: false } });
}

export function markAllRead(tx: Tx) {
  return tx.translation_notification.updateMany({
    where: { isRead: false },
    data: { isRead: true },
  });
}

export function create(
  tx: Tx,
  data: {
    type: TranslationNotificationType;
    message: string;
    metadata?: Prisma.InputJsonValue;
  },
) {
  return tx.translation_notification.create({
    data: {
      type: data.type,
      message: data.message,
      isRead: false,
      ...(data.metadata !== undefined ? { metadata: data.metadata } : {}),
    },
  });
}
