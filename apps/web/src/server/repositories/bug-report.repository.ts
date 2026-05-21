// GA10 Task 3 — Prisma repository for `bug_report`.
//
// Pure functions that take a `PrismaClient` as first arg (per
// .claude/rules/prisma.md). Business logic (ACL, transition validation)
// lives in `bug-report.service.ts`.
import type { Prisma, PrismaClient, bug_report } from '@prisma/client';

export interface ListBugReportsOptions {
  cursor?: string;
  limit: number;
  status?: string;
  severity?: string;
  priority?: string;
  userId?: string;
  from?: Date;
  to?: Date;
}

export async function listBugReports(
  prisma: PrismaClient,
  opts: ListBugReportsOptions,
): Promise<{ rows: bug_report[]; nextCursor: string | null }> {
  const rows = await prisma.bug_report.findMany({
    where: {
      ...(opts.status ? { status: opts.status } : {}),
      ...(opts.severity ? { severity: opts.severity } : {}),
      ...(opts.priority ? { priority: opts.priority } : {}),
      ...(opts.userId ? { userId: opts.userId } : {}),
      ...((opts.from || opts.to)
        ? {
            createdAt: {
              ...(opts.from ? { gte: opts.from } : {}),
              ...(opts.to ? { lte: opts.to } : {}),
            },
          }
        : {}),
    },
    orderBy: { createdAt: 'desc' },
    take: opts.limit + 1,
    ...(opts.cursor ? { cursor: { id: opts.cursor }, skip: 1 } : {}),
  });

  const hasMore = rows.length > opts.limit;
  const page = hasMore ? rows.slice(0, opts.limit) : rows;
  return { rows: page, nextCursor: hasMore ? (page[page.length - 1]?.id ?? null) : null };
}

export async function findBugReportById(
  prisma: PrismaClient,
  id: string,
): Promise<bug_report | null> {
  return prisma.bug_report.findUnique({ where: { id } });
}

export interface CreateBugReportInput {
  userId: string;
  description: string;
  severity: string;
  pageUrl?: string | null;
  userAgent?: string | null;
  answers: Prisma.InputJsonValue;
  screenshotKey?: string | null;
  recordingKey?: string | null;
  recentActions: Prisma.InputJsonValue;
  consoleErrors?: Prisma.InputJsonValue;
  status?: string;
}

export async function createBugReport(
  prisma: PrismaClient,
  data: CreateBugReportInput,
): Promise<bug_report> {
  return prisma.bug_report.create({
    data: {
      userId: data.userId,
      description: data.description,
      severity: data.severity,
      pageUrl: data.pageUrl ?? null,
      userAgent: data.userAgent ?? null,
      answers: data.answers,
      screenshotKey: data.screenshotKey ?? null,
      recordingKey: data.recordingKey ?? null,
      recentActions: data.recentActions,
      consoleErrors: data.consoleErrors ?? ([] as Prisma.InputJsonValue),
      status: data.status ?? 'open',
    },
  });
}

export async function updateBugReportStatus(
  prisma: PrismaClient,
  id: string,
  status: string,
): Promise<bug_report> {
  return prisma.bug_report.update({
    where: { id },
    data: { status },
  });
}
