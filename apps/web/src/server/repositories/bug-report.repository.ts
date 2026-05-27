import type { Prisma, PrismaClient } from '@prisma/client';
import type {
  BugReportListFilters,
  BugReportStatus,
  BugReportSeverity,
  BugReportPriority,
} from '@ga10/shared';

export interface BugReportRow {
  id: string;
  userId: string;
  title: string;
  description: string;
  steps: string | null;
  severity: string;
  priority: string | null;
  status: string;
  pageUrl: string | null;
  userAgent: string | null;
  duplicateOf: string | null;
  screenshotKey: string | null;
  recordingKey: string | null;
  recentActions: Prisma.JsonValue;
  consoleErrors: Prisma.JsonValue;
  answers: Prisma.JsonValue;
  createdAt: Date;
  updatedAt: Date;
}

export interface BugReportListRow extends BugReportRow {
  assigneeEmail: string | null;
  assigneeName: string | null;
}

export interface CreateBugReportInput {
  id: string;
  userId: string;
  title: string;
  description: string;
  steps: string | null;
  severity: BugReportSeverity;
  pageUrl: string;
  userAgent: string;
  recentActions: unknown;
  consoleErrors: unknown;
  screenshotKey: string | null;
  recordingKey: string | null;
}

const BASE_SELECT = {
  id: true,
  userId: true,
  title: true,
  description: true,
  steps: true,
  severity: true,
  priority: true,
  status: true,
  pageUrl: true,
  userAgent: true,
  duplicateOf: true,
  screenshotKey: true,
  recordingKey: true,
  recentActions: true,
  consoleErrors: true,
  answers: true,
  createdAt: true,
  updatedAt: true,
} as const;

export async function createBugReport(
  prisma: PrismaClient,
  data: CreateBugReportInput,
): Promise<BugReportRow> {
  return prisma.bug_report.create({
    data: {
      id: data.id,
      userId: data.userId,
      title: data.title,
      description: data.description,
      steps: data.steps ?? undefined,
      severity: data.severity,
      pageUrl: data.pageUrl,
      userAgent: data.userAgent,
      recentActions: (data.recentActions ?? []) as Prisma.InputJsonValue,
      consoleErrors: (data.consoleErrors ?? []) as Prisma.InputJsonValue,
      screenshotKey: data.screenshotKey,
      recordingKey: data.recordingKey,
      answers: [] as unknown as Prisma.InputJsonValue,
      status: 'open',
    },
    select: BASE_SELECT,
  });
}

export async function findBugReportById(
  prisma: PrismaClient,
  id: string,
): Promise<BugReportRow | null> {
  return prisma.bug_report.findUnique({ where: { id }, select: BASE_SELECT });
}

export async function findBugReportWithAssignment(prisma: PrismaClient, id: string) {
  return prisma.bug_report.findUnique({
    where: { id },
    select: {
      ...BASE_SELECT,
      assignments: {
        select: {
          id: true,
          assigneeEmail: true,
          assigneeName: true,
          assignedById: true,
          assignedAt: true,
        },
      },
    },
  });
}

export interface ListBugReportsOpts extends BugReportListFilters {}

export async function listBugReports(prisma: PrismaClient, opts: ListBugReportsOpts) {
  const where: Prisma.bug_reportWhereInput = {};
  if (opts.status) where.status = opts.status;
  if (opts.severity) where.severity = opts.severity;
  if (opts.priority) where.priority = opts.priority;
  if (opts.userId) where.userId = opts.userId;
  if (opts.title) where.title = { contains: opts.title, mode: 'insensitive' };
  if (opts.dateFrom || opts.dateTo) {
    where.createdAt = {};
    if (opts.dateFrom) where.createdAt.gte = new Date(opts.dateFrom);
    if (opts.dateTo) where.createdAt.lte = new Date(opts.dateTo);
  }
  if (typeof opts.hasAssignment === 'boolean') {
    where.assignments = opts.hasAssignment ? { some: {} } : { none: {} };
  }
  const limit = opts.limit ?? 50;
  const rows = await prisma.bug_report.findMany({
    where,
    select: {
      ...BASE_SELECT,
      assignments: {
        select: { assigneeEmail: true, assigneeName: true },
        take: 1,
      },
    },
    orderBy: [{ createdAt: 'desc' }],
    take: limit + 1,
    ...(opts.cursor ? { cursor: { id: opts.cursor }, skip: 1 } : {}),
  });

  const hasMore = rows.length > limit;
  const trimmed = hasMore ? rows.slice(0, limit) : rows;
  const items: BugReportListRow[] = trimmed.map((r) => {
    const { assignments, ...rest } = r;
    const a = assignments[0];
    return {
      ...rest,
      assigneeEmail: a?.assigneeEmail ?? null,
      assigneeName: a?.assigneeName ?? null,
    };
  });
  const nextCursor = hasMore ? trimmed[trimmed.length - 1]?.id : null;
  return { items, nextCursor };
}

export async function updateBugReportStatus(
  prisma: PrismaClient,
  id: string,
  status: BugReportStatus,
): Promise<BugReportRow> {
  return prisma.bug_report.update({
    where: { id },
    data: { status },
    select: BASE_SELECT,
  });
}

export async function updateBugReport(
  prisma: PrismaClient,
  id: string,
  data: { status?: BugReportStatus; priority?: BugReportPriority; duplicateOf?: string | null },
): Promise<BugReportRow> {
  return prisma.bug_report.update({
    where: { id },
    data: {
      ...(data.status ? { status: data.status } : {}),
      ...(data.priority ? { priority: data.priority } : {}),
      ...('duplicateOf' in data ? { duplicateOf: data.duplicateOf } : {}),
    },
    select: BASE_SELECT,
  });
}

export async function markAsDuplicate(
  prisma: PrismaClient,
  id: string,
  targetId: string,
): Promise<BugReportRow> {
  return prisma.bug_report.update({
    where: { id },
    data: { duplicateOf: targetId, status: 'closed' },
    select: BASE_SELECT,
  });
}

export async function countRecentByUserAndPage(
  prisma: PrismaClient,
  userId: string,
  pageUrl: string,
  hours: number,
): Promise<{ count: number; lastReportId: string | null; lastReportedAt: Date | null }> {
  const since = new Date(Date.now() - hours * 3600_000);
  const rows = await prisma.bug_report.findMany({
    where: { userId, pageUrl, createdAt: { gte: since } },
    select: { id: true, createdAt: true },
    orderBy: { createdAt: 'desc' },
    take: 50,
  });
  return {
    count: rows.length,
    lastReportId: rows[0]?.id ?? null,
    lastReportedAt: rows[0]?.createdAt ?? null,
  };
}

export async function countSimilarReportsByRoute(
  prisma: PrismaClient,
  pageUrl: string,
  hours: number,
): Promise<number> {
  const since = new Date(Date.now() - hours * 3600_000);
  return prisma.bug_report.count({
    where: { pageUrl, createdAt: { gte: since }, duplicateOf: null },
  });
}

export async function findUserBugReports(
  prisma: PrismaClient,
  userId: string,
  limit: number,
): Promise<BugReportRow[]> {
  return prisma.bug_report.findMany({
    where: { userId },
    select: BASE_SELECT,
    orderBy: { createdAt: 'desc' },
    take: limit,
  });
}

export interface BugReportCommentRow {
  id: string;
  bugReportId: string;
  userId: string;
  content: string;
  createdAt: Date;
  firstName: string | null;
  lastName: string | null;
}

export async function addBugReportComment(
  prisma: PrismaClient,
  bugReportId: string,
  userId: string,
  content: string,
): Promise<BugReportCommentRow> {
  const row = await prisma.bug_report_comment.create({
    data: { bugReportId, userId, content },
    select: {
      id: true,
      bugReportId: true,
      userId: true,
      content: true,
      createdAt: true,
      user: { select: { firstName: true, lastName: true } },
    },
  });
  return {
    id: row.id,
    bugReportId: row.bugReportId,
    userId: row.userId,
    content: row.content,
    createdAt: row.createdAt,
    firstName: row.user?.firstName ?? null,
    lastName: row.user?.lastName ?? null,
  };
}

export async function listBugReportComments(
  prisma: PrismaClient,
  bugReportId: string,
): Promise<BugReportCommentRow[]> {
  const rows = await prisma.bug_report_comment.findMany({
    where: { bugReportId },
    orderBy: { createdAt: 'asc' },
    select: {
      id: true,
      bugReportId: true,
      userId: true,
      content: true,
      createdAt: true,
      user: { select: { firstName: true, lastName: true } },
    },
  });
  return rows.map((r) => ({
    id: r.id,
    bugReportId: r.bugReportId,
    userId: r.userId,
    content: r.content,
    createdAt: r.createdAt,
    firstName: r.user?.firstName ?? null,
    lastName: r.user?.lastName ?? null,
  }));
}

export interface BugReportAssignmentRow {
  id: string;
  bugReportId: string;
  assigneeEmail: string;
  assigneeName: string | null;
  assignedById: string;
  assignedAt: Date;
}

export async function upsertAssignment(
  prisma: PrismaClient,
  bugReportId: string,
  email: string,
  name: string | undefined,
  assignedById: string,
): Promise<BugReportAssignmentRow> {
  return prisma.bug_report_assignment.upsert({
    where: { bugReportId },
    create: {
      bugReportId,
      assigneeEmail: email,
      assigneeName: name ?? null,
      assignedById,
    },
    update: {
      assigneeEmail: email,
      assigneeName: name ?? null,
      assignedById,
      assignedAt: new Date(),
    },
  });
}

export async function getAssignment(
  prisma: PrismaClient,
  bugReportId: string,
): Promise<BugReportAssignmentRow | null> {
  return prisma.bug_report_assignment.findUnique({ where: { bugReportId } });
}

export interface BugReportHistoryRow {
  id: string;
  bugReportId: string;
  userId: string;
  fromStatus: string;
  toStatus: string;
  createdAt: Date;
  firstName: string | null;
  lastName: string | null;
}

export async function insertHistory(
  prisma: PrismaClient,
  bugReportId: string,
  userId: string,
  fromStatus: string,
  toStatus: string,
): Promise<void> {
  await prisma.bug_report_history.create({
    data: { bugReportId, userId, fromStatus, toStatus },
  });
}

export async function listHistory(
  prisma: PrismaClient,
  bugReportId: string,
  limit = 50,
): Promise<BugReportHistoryRow[]> {
  const rows = await prisma.bug_report_history.findMany({
    where: { bugReportId },
    orderBy: { createdAt: 'desc' },
    take: limit,
    select: {
      id: true,
      bugReportId: true,
      userId: true,
      fromStatus: true,
      toStatus: true,
      createdAt: true,
      user: { select: { firstName: true, lastName: true } },
    },
  });
  return rows.map((r) => ({
    id: r.id,
    bugReportId: r.bugReportId,
    userId: r.userId,
    fromStatus: r.fromStatus,
    toStatus: r.toStatus,
    createdAt: r.createdAt,
    firstName: r.user?.firstName ?? null,
    lastName: r.user?.lastName ?? null,
  }));
}

export interface AnalyticsCacheRow {
  id: string;
  generatedAt: Date;
  data: Prisma.JsonValue;
  expiresAt: Date;
}

export async function getAnalyticsCache(
  prisma: PrismaClient,
): Promise<AnalyticsCacheRow | null> {
  return prisma.bug_report_analytics_cache.findFirst({
    where: { expiresAt: { gt: new Date() } },
    orderBy: { generatedAt: 'desc' },
  });
}

export async function setAnalyticsCache(
  prisma: PrismaClient,
  data: unknown,
  expiresAt: Date,
): Promise<AnalyticsCacheRow> {
  return prisma.bug_report_analytics_cache.create({
    data: { data: data as Prisma.InputJsonValue, expiresAt },
  });
}

export async function countByStatus(prisma: PrismaClient): Promise<Record<string, number>> {
  const rows = await prisma.bug_report.groupBy({
    by: ['status'],
    _count: { _all: true },
  });
  return Object.fromEntries(rows.map((r) => [r.status, r._count._all]));
}

export async function countByPriority(prisma: PrismaClient): Promise<Record<string, number>> {
  const rows = await prisma.bug_report.groupBy({
    by: ['priority'],
    _count: { _all: true },
  });
  return Object.fromEntries(rows.map((r) => [r.priority ?? 'unset', r._count._all]));
}

export async function countResolvedSince(prisma: PrismaClient, since: Date): Promise<number> {
  return prisma.bug_report.count({
    where: { status: 'resolved', updatedAt: { gte: since } },
  });
}

export async function getTopRoutes(
  prisma: PrismaClient,
  limit: number,
): Promise<Array<{ pageUrl: string; count: number }>> {
  const rows = await prisma.bug_report.groupBy({
    by: ['pageUrl'],
    _count: { _all: true },
    orderBy: { _count: { id: 'desc' } },
    take: limit,
  });
  return rows.map((r) => ({ pageUrl: r.pageUrl ?? '', count: r._count._all }));
}

export async function getTrendByWeek(
  prisma: PrismaClient,
  weeks: number,
): Promise<Array<{ week: string; count: number }>> {
  const since = new Date();
  since.setDate(since.getDate() - weeks * 7);
  const rows = await prisma.$queryRaw<Array<{ week: Date; count: bigint }>>`
    SELECT date_trunc('week', created_at) AS week, COUNT(*)::bigint AS count
    FROM bug_report
    WHERE created_at >= ${since}
    GROUP BY 1
    ORDER BY 1 ASC
  `;
  return rows.map((r) => ({ week: r.week.toISOString(), count: Number(r.count) }));
}
