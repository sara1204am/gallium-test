import { randomUUID } from 'node:crypto';
import {
  isValidBugReportTransition,
  type BugReportListFilters,
  type BugReportStatus,
  type BugReportSubmitMeta,
} from '@ga10/shared';
import type { RequestContext } from '../http/context';
import {
  BadRequestError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
  TooManyRequestsError,
} from '../http/errors';
import { consumeRateLimit } from '../http/rate-limit';
import { storage } from '../storage/storage';
import { bugReportAiQueue } from '../queues/bug-report-ai.queue';
import {
  createBugReport,
  findBugReportById,
  findBugReportWithAssignment,
  listBugReports,
  updateBugReportStatus,
  updateBugReport,
  markAsDuplicate as repoMarkAsDuplicate,
  countRecentByUserAndPage,
  findUserBugReports,
  addBugReportComment,
  listBugReportComments,
  upsertAssignment,
  getAssignment,
  insertHistory,
  listHistory,
} from '../repositories/bug-report.repository';
import { notifyBugResolved } from './notifications/resolved-bug-notification';
import { renderBugAssigned } from '../mailer/templates/bug-assigned';
import { send as sendMail } from '../mailer';

const RATE_LIMIT_OPTS = { name: 'bug-report-submit', points: 5, duration: 3600 };
const PRESIGN_TTL_15_MIN = 15 * 60;
const PRESIGN_TTL_24_HOURS = 24 * 3600;

export interface SubmitBugInput {
  userId: string;
  meta: BugReportSubmitMeta;
  screenshot?: { buffer: Buffer; mime: string } | null;
  video?: { buffer: Buffer; mime: string } | null;
}

export async function submitBugReport(
  ctx: RequestContext,
  input: SubmitBugInput,
): Promise<{ id: string; jobId: string }> {
  try {
    await consumeRateLimit(ctx.redis, RATE_LIMIT_OPTS, input.userId);
  } catch (err) {
    if (err instanceof TooManyRequestsError) throw err;
    throw err;
  }

  const id = randomUUID();
  const ts = Date.now();
  let screenshotKey: string | null = null;
  let recordingKey: string | null = null;

  if (input.screenshot) {
    screenshotKey = `bug-reports/${id}/screenshot-${ts}.png`;
    await storage.put(screenshotKey, input.screenshot.buffer, input.screenshot.mime);
  }
  if (input.video) {
    recordingKey = `bug-reports/${id}/recording-${ts}.webm`;
    await storage.put(recordingKey, input.video.buffer, input.video.mime);
  }

  const row = await createBugReport(ctx.prisma, {
    id,
    userId: input.userId,
    title: input.meta.title,
    description: input.meta.description,
    steps: input.meta.steps ?? null,
    severity: input.meta.severity,
    pageUrl: input.meta.pageUrl,
    userAgent: input.meta.userAgent,
    recentActions: input.meta.recentActions,
    consoleErrors: input.meta.consoleErrors,
    screenshotKey,
    recordingKey,
  });

  await insertHistory(ctx.prisma, row.id, input.userId, '', 'open');

  const job = await bugReportAiQueue.add('bug-report-ai', { bugReportId: row.id });
  return { id: row.id, jobId: String(job.id ?? '') };
}

export interface UpdateStatusInput {
  id: string;
  userId: string;
  newStatus: BugReportStatus;
  adminNote?: string;
}

export async function updateStatusService(
  ctx: RequestContext,
  input: UpdateStatusInput,
) {
  const row = await findBugReportById(ctx.prisma, input.id);
  if (!row) throw new NotFoundError('bug_report_not_found');
  const from = row.status as BugReportStatus;
  if (from === input.newStatus) return row;
  if (!isValidBugReportTransition(from, input.newStatus)) {
    throw new BadRequestError('invalid_status_transition', { from, to: input.newStatus });
  }
  const updated = await updateBugReportStatus(ctx.prisma, input.id, input.newStatus);
  await insertHistory(ctx.prisma, input.id, input.userId, from, input.newStatus);
  if (input.newStatus === 'resolved') {
    await notifyBugResolved(ctx, {
      bugReportId: input.id,
      reporterUserId: row.userId,
      title: row.title,
      description: row.description,
      reportedAt: row.createdAt,
      adminNote: input.adminNote,
    }).catch((err) =>
      ctx.logger.warn({ err, bugReportId: input.id }, 'updateStatusService: notify failed'),
    );
  }
  return updated;
}

export async function markDuplicateService(
  ctx: RequestContext,
  input: { id: string; userId: string; targetId: string },
) {
  if (input.id === input.targetId) throw new BadRequestError('cannot_mark_self_as_duplicate');
  const [row, target] = await Promise.all([
    findBugReportById(ctx.prisma, input.id),
    findBugReportById(ctx.prisma, input.targetId),
  ]);
  if (!row) throw new NotFoundError('bug_report_not_found');
  if (!target) throw new NotFoundError('target_bug_report_not_found');
  const updated = await repoMarkAsDuplicate(ctx.prisma, input.id, input.targetId);
  await insertHistory(
    ctx.prisma,
    input.id,
    input.userId,
    row.status,
    'closed',
  );
  return updated;
}

export interface AddCommentInput {
  id: string;
  userId: string;
  content: string;
}

export async function addCommentService(ctx: RequestContext, input: AddCommentInput) {
  const row = await findBugReportById(ctx.prisma, input.id);
  if (!row) throw new NotFoundError('bug_report_not_found');
  return addBugReportComment(ctx.prisma, input.id, input.userId, input.content);
}

export async function listCommentsService(ctx: RequestContext, id: string) {
  const row = await findBugReportById(ctx.prisma, id);
  if (!row) throw new NotFoundError('bug_report_not_found');
  return listBugReportComments(ctx.prisma, id);
}

export interface AssignBugInput {
  id: string;
  email: string;
  name?: string;
  assignedById: string;
}

export async function assignBugService(ctx: RequestContext, input: AssignBugInput) {
  const row = await findBugReportById(ctx.prisma, input.id);
  if (!row) throw new NotFoundError('bug_report_not_found');
  const assignment = await upsertAssignment(
    ctx.prisma,
    input.id,
    input.email,
    input.name,
    input.assignedById,
  );

  let screenshotUrl: string | null = null;
  if (row.screenshotKey) {
    try {
      screenshotUrl = await storage.presign(row.screenshotKey, 'get', PRESIGN_TTL_24_HOURS);
    } catch (err) {
      ctx.logger.warn({ err }, 'assignBugService: presign screenshot failed');
    }
  }

  const assigner = await ctx.prisma.user.findUnique({
    where: { id: input.assignedById },
    select: { firstName: true, lastName: true },
  });
  const deepLink = `/admin/bug-reports?selected=${row.id}`;
  const tpl = renderBugAssigned({
    title: row.title,
    description: row.description,
    steps: row.steps,
    severity: row.severity,
    pageUrl: row.pageUrl,
    screenshotUrl,
    deepLink,
    assignedByFirstName: assigner?.firstName ?? null,
    assignedByLastName: assigner?.lastName ?? null,
  });
  sendMail({ to: input.email, subject: tpl.subject, text: tpl.text, html: tpl.html }).catch(
    (err) => ctx.logger.warn({ err, bugReportId: input.id }, 'assignBugService: email failed'),
  );

  return assignment;
}

export async function getAssignmentService(ctx: RequestContext, id: string) {
  return getAssignment(ctx.prisma, id);
}

export async function listHistoryService(ctx: RequestContext, id: string, limit = 50) {
  const row = await findBugReportById(ctx.prisma, id);
  if (!row) throw new NotFoundError('bug_report_not_found');
  return listHistory(ctx.prisma, id, limit);
}

export async function getBugReportDetailService(ctx: RequestContext, id: string) {
  const row = await findBugReportWithAssignment(ctx.prisma, id);
  if (!row) throw new NotFoundError('bug_report_not_found');
  const history = await listHistory(ctx.prisma, id, 20);
  let screenshotUrl: string | null = null;
  let recordingUrl: string | null = null;
  if (row.screenshotKey) {
    screenshotUrl = await storage
      .presign(row.screenshotKey, 'get', PRESIGN_TTL_15_MIN)
      .catch(() => null);
  }
  if (row.recordingKey) {
    recordingUrl = await storage
      .presign(row.recordingKey, 'get', PRESIGN_TTL_15_MIN)
      .catch(() => null);
  }
  return { ...row, history, screenshotUrl, recordingUrl };
}

export async function listBugReportsService(
  ctx: RequestContext,
  filters: BugReportListFilters,
) {
  return listBugReports(ctx.prisma, filters);
}

export async function getRecentByUserAndPageService(
  ctx: RequestContext,
  userId: string,
  pageUrl: string,
  hours: number,
) {
  const r = await countRecentByUserAndPage(ctx.prisma, userId, pageUrl, hours);
  return {
    count: r.count,
    lastReportId: r.lastReportId,
    lastReportedAt: r.lastReportedAt?.toISOString() ?? null,
  };
}

export async function listUserOwnBugReportsService(
  ctx: RequestContext,
  userId: string,
  limit: number,
) {
  return findUserBugReports(ctx.prisma, userId, limit);
}

export async function batchUpdateStatusService(
  ctx: RequestContext,
  input: { ids: string[]; status: BugReportStatus; userId: string },
): Promise<{ results: Record<string, 'ok' | { error: string }> }> {
  const results: Record<string, 'ok' | { error: string }> = {};
  for (const id of input.ids) {
    try {
      const row = await findBugReportById(ctx.prisma, id);
      if (!row) {
        results[id] = { error: 'not_found' };
        continue;
      }
      const from = row.status as BugReportStatus;
      if (from === input.status) {
        results[id] = 'ok';
        continue;
      }
      if (!isValidBugReportTransition(from, input.status)) {
        results[id] = { error: 'invalid_transition' };
        continue;
      }
      await updateBugReportStatus(ctx.prisma, id, input.status);
      await insertHistory(ctx.prisma, id, input.userId, from, input.status);
      results[id] = 'ok';
    } catch (err) {
      ctx.logger.warn({ err, id }, 'batchUpdateStatusService: failed');
      results[id] = { error: 'internal' };
    }
  }
  return { results };
}

export async function updateBugReportFieldsService(
  ctx: RequestContext,
  input: {
    id: string;
    userId: string;
    status?: BugReportStatus;
    priority?: 'low' | 'medium' | 'high' | 'critical';
    duplicateOf?: string | null;
  },
) {
  const row = await findBugReportById(ctx.prisma, input.id);
  if (!row) throw new NotFoundError('bug_report_not_found');
  if (input.status) {
    const from = row.status as BugReportStatus;
    if (from !== input.status && !isValidBugReportTransition(from, input.status)) {
      throw new BadRequestError('invalid_status_transition', { from, to: input.status });
    }
    if (from !== input.status) {
      await insertHistory(ctx.prisma, input.id, input.userId, from, input.status);
    }
  }
  if (input.duplicateOf && input.duplicateOf === input.id) {
    throw new BadRequestError('cannot_mark_self_as_duplicate');
  }
  const updated = await updateBugReport(ctx.prisma, input.id, {
    status: input.status,
    priority: input.priority,
    duplicateOf: input.duplicateOf,
  });
  if (input.status === 'resolved') {
    await notifyBugResolved(ctx, {
      bugReportId: input.id,
      reporterUserId: row.userId,
      title: row.title,
      description: row.description,
      reportedAt: row.createdAt,
    }).catch((err) =>
      ctx.logger.warn({ err, bugReportId: input.id }, 'updateBugReportFieldsService: notify failed'),
    );
  }
  return updated;
}

// Re-exports for route handlers that don't need the service layer (e.g. read-only history).
export {
  ConflictError,
  ForbiddenError,
  NotFoundError,
  BadRequestError,
};
