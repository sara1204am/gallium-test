import type { PrismaClient } from '@prisma/client';
import type { AlertRecipientInput } from '../http/schemas/alert';

// ─── Shared include ───────────────────────────────────────────────────────────

const ALERT_INCLUDE = {
  createdBy:  { select: { id: true, firstName: true, lastName: true, email: true } },
  alertUsers: { select: { userId: true, readAt: true } },
  recipients: { select: { recipientType: true, recipientId: true } },
} as const;

// ─── Types ────────────────────────────────────────────────────────────────────

export type AlertRecipientRow = {
  recipientType: string;
  recipientId:   string | null;
};

export type AlertRow = {
  id:         string;
  createdAt:  Date;
  userId:     string;
  title:      string;
  content:    string;
  priority:   number;
  type:       number;
  scheduledAt: Date | null;
  sent:       boolean;
  softDelete: boolean | null;
  createdBy:  { id: string; firstName: string | null; lastName: string | null; email: string | null };
  alertUsers: { userId: string; readAt: Date | null }[];
  recipients: AlertRecipientRow[];
};

// ─── Queries ──────────────────────────────────────────────────────────────────

export async function listAlerts(
  prisma: PrismaClient,
  opts: { cursor?: string; limit: number; type?: number; sent?: boolean },
): Promise<{ rows: AlertRow[]; nextCursor: string | null }> {
  const rows = await prisma.alert.findMany({
    where: {
      softDelete: false,
      ...(opts.type !== undefined ? { type: opts.type } : {}),
      ...(opts.sent !== undefined ? { sent: opts.sent } : {}),
    },
    include: ALERT_INCLUDE,
    orderBy: { createdAt: 'desc' },
    take: opts.limit + 1,
    ...(opts.cursor ? { cursor: { id: opts.cursor }, skip: 1 } : {}),
  });

  const hasMore = rows.length > opts.limit;
  const page = hasMore ? rows.slice(0, opts.limit) : rows;
  return {
    rows: page as AlertRow[],
    nextCursor: hasMore ? (page[page.length - 1]?.id ?? null) : null,
  };
}

export async function findAlertById(prisma: PrismaClient, id: string): Promise<AlertRow | null> {
  return prisma.alert.findFirst({
    where: { id, softDelete: false },
    include: ALERT_INCLUDE,
  }) as Promise<AlertRow | null>;
}

export async function createAlert(
  prisma: PrismaClient,
  data: {
    userId:      string;
    title:       string;
    content:     string;
    priority:    number;
    type:        number;
    scheduledAt?: Date;
    recipients:  AlertRecipientInput[];
  },
): Promise<AlertRow> {
  return prisma.alert.create({
    data: {
      userId:      data.userId,
      title:       data.title,
      content:     data.content,
      priority:    data.priority,
      type:        data.type,
      scheduledAt: data.scheduledAt ?? null,
      sent:        false,
      softDelete:  false,
      recipients: {
        create: data.recipients.map((r) => ({
          recipientType: r.type,
          recipientId:   'id' in r ? r.id : null,
        })),
      },
    },
    include: ALERT_INCLUDE,
  }) as Promise<AlertRow>;
}

export async function markAlertSent(prisma: PrismaClient, id: string): Promise<void> {
  await prisma.alert.update({ where: { id }, data: { sent: true } });
}

export async function softDeleteAlert(prisma: PrismaClient, id: string): Promise<void> {
  await prisma.alert.update({ where: { id }, data: { softDelete: true } });
}

export async function upsertAlertUser(
  prisma: PrismaClient,
  alertId: string,
  userId: string,
): Promise<void> {
  await prisma.alert_user.upsert({
    where:  { alertId_userId: { alertId, userId } },
    create: { alertId, userId },
    update: {},
  });
}

export async function markAlertRead(
  prisma: PrismaClient,
  alertId: string,
  userId: string,
): Promise<void> {
  await prisma.alert_user.upsert({
    where:  { alertId_userId: { alertId, userId } },
    create: { alertId, userId, readAt: new Date() },
    update: { readAt: new Date() },
  });
}

export async function listUserAlerts(
  prisma: PrismaClient,
  userId: string,
  opts: { unreadOnly?: boolean; limit: number; cursor?: string },
): Promise<{ rows: AlertRow[]; nextCursor: string | null }> {
  const rows = await prisma.alert.findMany({
    where: {
      softDelete: false,
      sent: true,
      alertUsers: {
        some: {
          userId,
          ...(opts.unreadOnly ? { readAt: null } : {}),
        },
      },
    },
    include: ALERT_INCLUDE,
    orderBy: { createdAt: 'desc' },
    take: opts.limit + 1,
    ...(opts.cursor ? { cursor: { id: opts.cursor }, skip: 1 } : {}),
  });

  const hasMore = rows.length > opts.limit;
  const page = hasMore ? rows.slice(0, opts.limit) : rows;
  return {
    rows: page as AlertRow[],
    nextCursor: hasMore ? (page[page.length - 1]?.id ?? null) : null,
  };
}
