import type { PrismaClient } from '@prisma/client';

export async function listSystemLogs(
  prisma: PrismaClient,
  opts: {
    cursor?: string;
    limit: number;
    userId?: string;
    endpoint?: string;
    statusCode?: number;
    actionType?: string;
    from?: Date;
    to?: Date;
  },
) {
  const rows = await prisma.system_log.findMany({
    where: {
      isArchived: false,
      ...(opts.userId ? { userId: opts.userId } : {}),
      ...(opts.endpoint ? { endpoint: { contains: opts.endpoint } } : {}),
      ...(opts.statusCode !== undefined ? { statusCode: opts.statusCode } : {}),
      ...(opts.actionType ? { actionType: opts.actionType } : {}),
      ...((opts.from || opts.to) ? {
        createdAt: {
          ...(opts.from ? { gte: opts.from } : {}),
          ...(opts.to ? { lte: opts.to } : {}),
        },
      } : {}),
    },
    orderBy: { createdAt: 'desc' },
    take: opts.limit + 1,
    ...(opts.cursor ? { cursor: { id: opts.cursor }, skip: 1 } : {}),
  });

  const hasMore = rows.length > opts.limit;
  const page = hasMore ? rows.slice(0, opts.limit) : rows;
  return { rows: page, nextCursor: hasMore ? (page[page.length - 1]?.id ?? null) : null };
}

export async function writeSystemLog(
  prisma: PrismaClient,
  data: {
    userId?: string;
    ipAddress?: string;
    method?: string;
    endpoint?: string;
    statusCode?: number;
    responseTime?: number;
    actionType?: string;
    errorMessage?: string;
  },
): Promise<void> {
  await prisma.system_log.create({ data });
}

export async function listAuditLogs(
  prisma: PrismaClient,
  opts: {
    cursor?: string;
    limit: number;
    userId?: string;
    logType?: string;
    from?: Date;
    to?: Date;
  },
) {
  const rows = await prisma.audit_access_log.findMany({
    where: {
      ...(opts.userId ? { adminUserId: opts.userId } : {}),
      ...(opts.logType ? { logType: opts.logType } : {}),
      ...((opts.from || opts.to) ? {
        createdAt: {
          ...(opts.from ? { gte: opts.from } : {}),
          ...(opts.to ? { lte: opts.to } : {}),
        },
      } : {}),
    },
    orderBy: { createdAt: 'desc' },
    take: opts.limit + 1,
    ...(opts.cursor ? { cursor: { id: opts.cursor }, skip: 1 } : {}),
  });

  const hasMore = rows.length > opts.limit;
  const page = hasMore ? rows.slice(0, opts.limit) : rows;
  return { rows: page, nextCursor: hasMore ? (page[page.length - 1]?.id ?? null) : null };
}

export async function listAppLogs(
  prisma: PrismaClient,
  opts: {
    cursor?: string;
    limit: number;
    userId?: string;
    module?: string;
    level?: string;
    from?: Date;
    to?: Date;
  },
) {
  const rows = await prisma.unified_application_log.findMany({
    where: {
      ...(opts.userId ? { userId: opts.userId } : {}),
      ...(opts.module ? { module: opts.module } : {}),
      ...(opts.level ? { level: opts.level } : {}),
      ...((opts.from || opts.to) ? {
        createdAt: {
          ...(opts.from ? { gte: opts.from } : {}),
          ...(opts.to ? { lte: opts.to } : {}),
        },
      } : {}),
    },
    orderBy: { createdAt: 'desc' },
    take: opts.limit + 1,
    ...(opts.cursor ? { cursor: { id: opts.cursor }, skip: 1 } : {}),
  });

  const hasMore = rows.length > opts.limit;
  const page = hasMore ? rows.slice(0, opts.limit) : rows;
  return { rows: page, nextCursor: hasMore ? (page[page.length - 1]?.id ?? null) : null };
}

export async function writeAppLog(
  prisma: PrismaClient,
  data: {
    userId?: string;
    ipAddress?: string;
    module: string;
    actionType: string;
    metadata?: object;
    level?: string;
  },
): Promise<void> {
  await prisma.unified_application_log.create({ data: { ...data, metadata: data.metadata as never } });
}
