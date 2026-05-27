import type { PrismaClient } from '@prisma/client';
import type { BugReportStatus } from '@ga10/shared';
import { BUG_REPORT_ALLOWED_TRANSITIONS } from '@ga10/shared';
import { enforce } from '../auth/acl';
import { ForbiddenError, NotFoundError } from '../http/errors';
import * as repo from '../repositories/bug-report.repository';

type ServiceCtx = { prisma: PrismaClient; userId: string; roles: string[] };

async function requireRead(ctx: ServiceCtx): Promise<void> {
  if (!(await enforce(ctx.roles, 'bug-report:*', 'read'))) {
    throw new ForbiddenError('forbidden');
  }
}

async function requireWrite(ctx: ServiceCtx): Promise<void> {
  if (!(await enforce(ctx.roles, 'bug-report:*', 'write'))) {
    throw new ForbiddenError('forbidden');
  }
}

export async function listBugReportsService(
  ctx: ServiceCtx,
  opts: Parameters<typeof repo.listBugReports>[1],
) {
  await requireRead(ctx);
  return repo.listBugReports(ctx.prisma, opts);
}

export async function getBugReportService(ctx: ServiceCtx, id: string) {
  await requireRead(ctx);
  const row = await repo.findBugReportById(ctx.prisma, id);
  if (!row) throw new NotFoundError('bug_report_not_found');
  return row;
}

export async function updateBugReportStatusService(
  ctx: ServiceCtx,
  id: string,
  nextStatus: BugReportStatus,
) {
  await requireWrite(ctx);
  const report = await repo.findBugReportById(ctx.prisma, id);
  if (!report) throw new NotFoundError('bug_report_not_found');

  const allowed =
    BUG_REPORT_ALLOWED_TRANSITIONS[report.status as BugReportStatus];
  if (!allowed || !allowed.includes(nextStatus)) {
    const msg = `Cannot transition from '${report.status}' to '${nextStatus}'`;
    throw new Error(msg);
  }

  await repo.createHistory(ctx.prisma, {
    bugReportId: id,
    userId: ctx.userId,
    fromStatus: report.status,
    toStatus: nextStatus,
  });
  return repo.updateBugReportStatus(ctx.prisma, id, nextStatus);
}

export async function batchUpdateStatusService(
  ctx: ServiceCtx,
  ids: string[],
  status: BugReportStatus,
) {
  await requireWrite(ctx);
  const results: Record<string, 'ok' | { error: string }> = {};
  for (const id of ids) {
    try {
      await updateBugReportStatusService(ctx, id, status);
      results[id] = 'ok';
    } catch (e: unknown) {
      results[id] = { error: (e as Error).message };
    }
  }
  return { results };
}

export async function createBugReportService(
  ctx: { prisma: PrismaClient; userId: string },
  data: Parameters<typeof repo.createBugReport>[1],
) {
  return repo.createBugReport(ctx.prisma, { ...data, userId: ctx.userId });
}

export async function getUserReportsService(
  ctx: { prisma: PrismaClient; userId: string },
  limit?: number,
) {
  return repo.getUserReports(ctx.prisma, ctx.userId, limit);
}

export async function getBugReportMediaService(ctx: ServiceCtx, id: string) {
  await requireRead(ctx);
  const report = await repo.findBugReportById(ctx.prisma, id);
  if (!report) throw new NotFoundError('bug_report_not_found');
  return {
    screenshotKey: report.screenshotKey,
    recordingKey: report.recordingKey,
  };
}

export async function addCommentService(
  ctx: ServiceCtx,
  bugReportId: string,
  content: string,
) {
  await requireWrite(ctx);
  return repo.createComment(ctx.prisma, {
    bugReportId,
    userId: ctx.userId,
    content,
  });
}

export async function listCommentsService(
  ctx: ServiceCtx,
  bugReportId: string,
) {
  await requireRead(ctx);
  return repo.listComments(ctx.prisma, bugReportId);
}

export async function assignService(
  ctx: ServiceCtx,
  bugReportId: string,
  assigneeEmail: string,
  assigneeName?: string,
) {
  await requireWrite(ctx);
  return repo.upsertAssignment(ctx.prisma, {
    bugReportId,
    assigneeEmail,
    assigneeName,
    assignedById: ctx.userId,
  });
}

export async function checkRecentService(
  ctx: { prisma: PrismaClient; userId: string },
  pageUrl: string,
  hours: number = 24,
) {
  return repo.countRecentByUserAndUrl(ctx.prisma, ctx.userId, pageUrl, hours);
}

export async function getAnalyticsService(
  ctx: ServiceCtx,
  from: Date,
  to: Date,
) {
  await requireRead(ctx);
  const cached = await repo.getAnalyticsCache(ctx.prisma);
  if (cached) return cached.data;
  const data = await repo.getAnalyticsData(ctx.prisma, from, to);
  await repo.upsertAnalyticsCache(ctx.prisma, data);
  return data;
}

export async function markDuplicateService(
  ctx: ServiceCtx,
  id: string,
  duplicateOf: string,
) {
  await requireWrite(ctx);
  await repo.createHistory(ctx.prisma, {
    bugReportId: id,
    userId: ctx.userId,
    fromStatus: 'open',
    toStatus: 'closed',
  });
  return repo.markBugReportDuplicate(ctx.prisma, id, duplicateOf);
}
