import type { Prisma, PrismaClient } from '@prisma/client';

export interface ListBugReportsOpts {
  cursor?: string;
  limit?: number;
  status?: string;
  severity?: string;
  priority?: string;
  userId?: string;
  from?: string;
  to?: string;
  title?: string;
  hasAssignment?: boolean;
}

export async function listBugReports(
  prisma: PrismaClient,
  opts: ListBugReportsOpts,
) {
  const where: Prisma.bug_reportWhereInput = {};

  if (opts.status) where.status = opts.status;
  if (opts.severity) where.severity = opts.severity;
  if (opts.priority) where.priority = opts.priority;
  if (opts.userId) where.userId = opts.userId;

  if (opts.from || opts.to) {
    where.createdAt = {};
    if (opts.from) where.createdAt.gte = new Date(opts.from);
    if (opts.to) where.createdAt.lte = new Date(opts.to);
  }

  if (opts.title)
    where.title = { contains: opts.title, mode: 'insensitive' };

  if (opts.hasAssignment !== undefined) {
    where.assignments = opts.hasAssignment ? { some: {} } : { none: {} };
  }

  const take = Math.min(opts.limit ?? 50, 100);
  const rows = await prisma.bug_report.findMany({
    where,
    take: take + 1,
    ...(opts.cursor ? { cursor: { id: opts.cursor }, skip: 1 } : {}),
    orderBy: { createdAt: 'desc' },
    include: {
      assignments: { select: { assigneeEmail: true, assigneeName: true } },
    },
  });

  const hasMore = rows.length > take;
  const data = hasMore ? rows.slice(0, take) : rows;
  return { rows: data, nextCursor: hasMore ? (data[data.length - 1]?.id ?? null) : null };
}

export async function findBugReportById(prisma: PrismaClient, id: string) {
  return prisma.bug_report.findUnique({
    where: { id },
    include: {
      assignments: true,
      history: { orderBy: { createdAt: 'desc' }, take: 50 },
      comments: {
        orderBy: { createdAt: 'asc' },
        include: {
          user: { select: { id: true, firstName: true, lastName: true } },
        },
      },
    },
  });
}

export async function createBugReport(
  prisma: PrismaClient,
  data: {
    userId: string;
    title: string;
    description: string;
    steps?: string;
    severity: string;
    pageUrl?: string;
    userAgent?: string;
    recentActions: unknown;
    consoleErrors: unknown;
    screenshotKey?: string;
    recordingKey?: string;
  },
) {
  return prisma.bug_report.create({
    data: {
      userId: data.userId,
      title: data.title,
      description: data.description,
      steps: data.steps ?? null,
      severity: data.severity,
      pageUrl: data.pageUrl ?? null,
      userAgent: data.userAgent ?? null,
      recentActions: data.recentActions as Prisma.InputJsonValue,
      consoleErrors:
        (data.consoleErrors as Prisma.InputJsonValue) ??
        ([] as Prisma.InputJsonValue),
      screenshotKey: data.screenshotKey ?? null,
      recordingKey: data.recordingKey ?? null,
      answers: [] as Prisma.InputJsonValue,
    },
  });
}

export async function updateBugReportStatus(
  prisma: PrismaClient,
  id: string,
  status: string,
) {
  return prisma.bug_report.update({ where: { id }, data: { status } });
}

export async function markBugReportDuplicate(
  prisma: PrismaClient,
  id: string,
  duplicateOf: string,
) {
  return prisma.bug_report.update({
    where: { id },
    data: { duplicateOf, status: 'closed' },
  });
}

export async function unmarkBugReportDuplicate(
  prisma: PrismaClient,
  id: string,
) {
  return prisma.bug_report.update({
    where: { id },
    data: { duplicateOf: null },
  });
}

export async function createComment(
  prisma: PrismaClient,
  data: {
    bugReportId: string;
    userId: string;
    content: string;
  },
) {
  return prisma.bug_report_comment.create({
    data,
    include: {
      user: { select: { id: true, firstName: true, lastName: true } },
    },
  });
}

export async function listComments(
  prisma: PrismaClient,
  bugReportId: string,
) {
  return prisma.bug_report_comment.findMany({
    where: { bugReportId },
    orderBy: { createdAt: 'asc' },
    include: {
      user: { select: { id: true, firstName: true, lastName: true } },
    },
  });
}

export async function upsertAssignment(
  prisma: PrismaClient,
  data: {
    bugReportId: string;
    assigneeEmail: string;
    assigneeName?: string;
    assignedById: string;
  },
) {
  return prisma.bug_report_assignment.upsert({
    where: { bugReportId: data.bugReportId },
    create: { ...data, assignedAt: new Date() },
    update: {
      assigneeEmail: data.assigneeEmail,
      assigneeName: data.assigneeName,
      assignedById: data.assignedById,
      assignedAt: new Date(),
    },
  });
}

export async function createHistory(
  prisma: PrismaClient,
  data: {
    bugReportId: string;
    userId: string;
    fromStatus: string;
    toStatus: string;
  },
) {
  return prisma.bug_report_history.create({ data });
}

export async function countRecentByUserAndUrl(
  prisma: PrismaClient,
  userId: string,
  pageUrl: string,
  hours: number,
) {
  const since = new Date(Date.now() - hours * 60 * 60 * 1000);
  const count = await prisma.bug_report.count({
    where: { userId, pageUrl, createdAt: { gte: since } },
  });
  const last = await prisma.bug_report.findFirst({
    where: { userId, pageUrl, createdAt: { gte: since } },
    orderBy: { createdAt: 'desc' },
    select: { id: true, createdAt: true },
  });
  return {
    count,
    lastReportId: last?.id ?? null,
    lastReportedAt: last?.createdAt?.toISOString() ?? null,
  };
}

export async function countTrendByRoute(
  prisma: PrismaClient,
  pageUrl: string,
  hours: number,
) {
  const since = new Date(Date.now() - hours * 60 * 60 * 1000);
  return prisma.bug_report.count({
    where: {
      pageUrl: { startsWith: pageUrl },
      createdAt: { gte: since },
      duplicateOf: null,
    },
  });
}

export async function getUserReports(
  prisma: PrismaClient,
  userId: string,
  limit: number = 50,
) {
  return prisma.bug_report.findMany({
    where: { userId },
    orderBy: { createdAt: 'desc' },
    take: limit,
  });
}

export async function getAnalyticsData(
  prisma: PrismaClient,
  from: Date,
  to: Date,
) {
  const [total, byStatus, byPriority, bySeverity, resolvedWeek, byRoute] =
    await Promise.all([
      prisma.bug_report.count({
        where: { createdAt: { gte: from, lte: to } },
      }),
      prisma.bug_report.groupBy({
        by: ['status'],
        where: { createdAt: { gte: from, lte: to } },
        _count: true,
      }),
      prisma.bug_report.groupBy({
        by: ['priority'],
        where: { createdAt: { gte: from, lte: to } },
        _count: true,
      }),
      prisma.bug_report.groupBy({
        by: ['severity'],
        where: { createdAt: { gte: from, lte: to } },
        _count: true,
      }),
      prisma.bug_report.count({
        where: {
          status: 'resolved',
          updatedAt: {
            gte: new Date(Date.now() - 7 * 24 * 60 * 60 * 1000),
          },
        },
      }),
      prisma.bug_report.groupBy({
        by: ['pageUrl'],
        where: { createdAt: { gte: from, lte: to } },
        _count: true,
        orderBy: { _count: { pageUrl: 'desc' } },
        take: 10,
      }),
    ]);

  return {
    total,
    byStatus,
    byPriority,
    bySeverity,
    resolvedWeek,
    byRoute,
  };
}

export async function getAnalyticsCache(prisma: PrismaClient) {
  return prisma.bug_report_analytics_cache.findFirst({
    where: { expiresAt: { gt: new Date() } },
    orderBy: { generatedAt: 'desc' },
  });
}

export async function upsertAnalyticsCache(
  prisma: PrismaClient,
  data: unknown,
) {
  const expiresAt = new Date(Date.now() + 4 * 60 * 60 * 1000);
  return prisma.bug_report_analytics_cache.create({
    data: { data: data as Prisma.InputJsonValue, expiresAt },
  });
}
