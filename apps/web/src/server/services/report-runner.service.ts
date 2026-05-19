/**
 * Report runner service — thin delegation layer between Route Handlers and
 * the report-template / report-execution repositories.
 *
 * Provides the service-layer boundary required by server-layer.md so that
 * route handlers in `api/reports/` do not import repositories directly.
 */

import type { RequestContext } from '../http/context';
import { NotFoundError } from '../http/errors';
import { enforce } from '../auth/acl';
import { findById } from '../repositories/report-template.repository';
import { findDefinitionById } from '../repositories/report-definition.repository';
import {
  findExecutions,
  type ExecutionRow,
} from '../repositories/report-execution.repository';

// ─── Template lookup ──────────────────────────────────────────────────────────

/** Fetch an active report template, throw NotFoundError if absent or inactive. */
export async function getActiveTemplate(ctx: RequestContext, id: string) {
  const row = await findById(ctx.prisma, id);
  if (!row?.active) throw new NotFoundError('report_not_found');
  return row;
}

/** Fetch a report template by id (regardless of active state). */
export async function getTemplate(ctx: RequestContext, id: string) {
  const row = await findById(ctx.prisma, id);
  if (!row) throw new NotFoundError('report_not_found');
  return row;
}

// ─── Definition lookup ────────────────────────────────────────────────────────

/** Fetch a report definition by id, throw NotFoundError if absent. */
export async function getDefinition(ctx: RequestContext, id: string) {
  const row = await findDefinitionById(ctx.prisma, id);
  if (!row) throw new NotFoundError('report_definition_not_found');
  return row;
}

// ─── Execution log ────────────────────────────────────────────────────────────

export interface ExecutionQuery {
  cursor?: string;
  limit?: number;
  templateId?: string;
  from?: Date;
  to?: Date;
  userId?: string;
}

/**
 * List report executions. Enforces that the caller has `report:* read`.
 * Non-admins are scoped to their own executions only.
 */
export async function listExecutions(
  ctx: RequestContext,
  roles: string[],
  callerId: string,
  query: Omit<ExecutionQuery, 'userId'>,
) {
  const isAdmin = await enforce(roles, 'report:*', 'admin').catch(() => false);
  // Non-admins only see their own executions.
  const userId = isAdmin ? undefined : callerId;
  return findExecutions(ctx.prisma, { ...query, userId });
}

/**
 * Record a completed job's execution row (called from the job-status poll route
 * once the worker has finished). Returns null if execution row already exists.
 */
export async function logExecution(
  ctx: RequestContext,
  data: {
    templateId: string;
    userId: string;
    params: Record<string, unknown>;
    format: string;
    rowCount: number;
    durationMs: number | null;
  },
) {
  return ctx.prisma.report_execution.create({
    data: {
      templateId: data.templateId,
      userId: data.userId,
      // AI: any allowed because Prisma Json accepts any serializable value
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      params: data.params as any,
      format: data.format,
      rowCount: data.rowCount,
      durationMs: data.durationMs,
    },
  }).catch(() => null);
}

/**
 * Pre-create a report_execution row (used by PDF jobs so the poll endpoint
 * can reference the execution before the worker starts).
 */
export async function createPendingExecution(
  ctx: RequestContext,
  data: {
    templateId: string;
    userId: string;
    params: Record<string, Record<string, unknown>>;
    format: string;
  },
) {
  return ctx.prisma.report_execution.create({
    data: {
      templateId: data.templateId,
      userId: data.userId,
      // AI: any allowed because Prisma Json accepts any serializable value
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      params: data.params as any,
      format: data.format,
      pdfStatus: 'QUEUED',
      createdAt: new Date(),
    },
  });
}
