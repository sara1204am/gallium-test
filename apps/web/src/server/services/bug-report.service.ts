// GA10 Task 3 — bug-report service layer.
//
// Casbin enforcement: read/write requires `bug-report:*` permission. Default
// `admin` policies are seeded in `prisma/seed.ts`. Creation is allowed for
// any authed user — the route handler that calls `createBugReportService`
// is itself behind `withAuth`.
import type { Prisma } from '@prisma/client';
import type { RequestContext } from '../http/context';
import { ForbiddenError, NotFoundError, ValidationError } from '../http/errors';
import { enforce } from '../auth/acl';
import { storage } from '../storage';
import {
  listBugReports,
  findBugReportById,
  createBugReport,
  updateBugReportStatus,
  type CreateBugReportInput,
} from '../repositories/bug-report.repository';

const PRESIGN_TTL_SEC = 15 * 60; // 15 minutes — matches reqs.md:2497.

// Allowed status transitions enforced server-side as defense in depth even
// though the modal disables invalid options client-side.
const ALLOWED_TRANSITIONS: Record<string, readonly string[]> = {
  open: ['in_progress', 'closed'],
  in_progress: ['resolved', 'closed'],
  resolved: ['closed', 'open'],
  closed: ['open'],
};

async function requireBugReportRead(ctx: RequestContext): Promise<void> {
  const roles = ctx.user?.roles ?? [];
  if (!(await enforce(roles, 'bug-report:*', 'read'))) {
    throw new ForbiddenError('forbidden');
  }
}

async function requireBugReportWrite(ctx: RequestContext): Promise<void> {
  const roles = ctx.user?.roles ?? [];
  if (!(await enforce(roles, 'bug-report:*', 'write'))) {
    throw new ForbiddenError('forbidden');
  }
}

export interface ListBugReportsServiceOptions {
  cursor?: string;
  limit: number;
  status?: string;
  severity?: string;
  priority?: string;
  userId?: string;
  from?: string;
  to?: string;
}

export async function listBugReportsService(
  ctx: RequestContext,
  opts: ListBugReportsServiceOptions,
) {
  await requireBugReportRead(ctx);
  return listBugReports(ctx.prisma, {
    ...opts,
    from: opts.from ? new Date(opts.from) : undefined,
    to: opts.to ? new Date(opts.to) : undefined,
  });
}

export async function getBugReportService(ctx: RequestContext, id: string) {
  await requireBugReportRead(ctx);
  const row = await findBugReportById(ctx.prisma, id);
  if (!row) throw new NotFoundError('bug_report_not_found');
  return row;
}

export async function updateBugReportStatusService(
  ctx: RequestContext,
  id: string,
  nextStatus: string,
) {
  await requireBugReportWrite(ctx);
  const row = await findBugReportById(ctx.prisma, id);
  if (!row) throw new NotFoundError('bug_report_not_found');
  if (row.status === nextStatus) return row; // no-op
  const allowed = ALLOWED_TRANSITIONS[row.status] ?? [];
  if (!allowed.includes(nextStatus)) {
    throw new ValidationError({ code: 'invalid_status_transition', from: row.status, to: nextStatus });
  }
  return updateBugReportStatus(ctx.prisma, id, nextStatus);
}

export async function getBugReportMediaService(
  ctx: RequestContext,
  id: string,
): Promise<{ screenshotUrl: string | null; recordingUrl: string | null }> {
  await requireBugReportRead(ctx);
  const row = await findBugReportById(ctx.prisma, id);
  if (!row) throw new NotFoundError('bug_report_not_found');

  const [screenshotUrl, recordingUrl] = await Promise.all([
    row.screenshotKey ? storage.presign(row.screenshotKey, 'get', PRESIGN_TTL_SEC) : Promise.resolve(null),
    row.recordingKey ? storage.presign(row.recordingKey, 'get', PRESIGN_TTL_SEC) : Promise.resolve(null),
  ]);

  return { screenshotUrl, recordingUrl };
}

export interface CreateBugReportServiceInput {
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

export async function createBugReportService(
  ctx: RequestContext,
  data: CreateBugReportServiceInput,
) {
  // No ACL gate — any authed user can file a bug. The calling route is
  // already behind `withAuth` so `ctx.user` is set.
  return createBugReport(ctx.prisma, data as CreateBugReportInput);
}
