import type { RequestContext } from '../http/context';
import { ForbiddenError, NotFoundError, ValidationError } from '../http/errors';
import { enforce } from '../auth/acl';
import type { ReportDefinitionCreateInput, ReportDefinitionUpdateInput } from '../http/schemas/report-definition';
import { listQueryKeys } from '../reports/runner';
import { env } from '../env';
import {
  createDefinition,
  findDefinitionById,
  listDefinitions,
  listDefinitionHistory,
  publishDefinition,
  softDeleteDefinition,
  updateDefinition,
} from '../repositories/report-definition.repository';

const VALID_QUERY_KEYS = new Set(listQueryKeys().map((q) => q.key));

function assertValidQueryKey(queryKey: string): void {
  if (env.FEATURE_DYNAMIC_QUERY_BUILDER && queryKey.startsWith('custom:')) {
    return;
  }
  if (!VALID_QUERY_KEYS.has(queryKey)) {
    throw new ValidationError({ field: 'queryKey', allowed: [...VALID_QUERY_KEYS], received: queryKey });
  }
}

async function requireReportWrite(ctx: RequestContext) {
  if (!(await enforce(ctx.user?.roles ?? [], 'report:*', 'write'))) {
    throw new ForbiddenError('report_write_denied');
  }
}

async function requireReportRead(ctx: RequestContext) {
  if (!(await enforce(ctx.user?.roles ?? [], 'report:*', 'read'))) {
    throw new ForbiddenError('report_read_denied');
  }
}

export async function listDefinitionsService(ctx: RequestContext, opts: { cursor?: string; limit?: number; status?: string }) {
  await requireReportRead(ctx);
  return listDefinitions(ctx.prisma, opts);
}

export async function getDefinitionService(ctx: RequestContext, id: string) {
  await requireReportRead(ctx);
  const row = await findDefinitionById(ctx.prisma, id);
  if (!row) throw new NotFoundError(`Report definition ${id} not found`);
  return row;
}

export async function createDefinitionService(ctx: RequestContext, input: ReportDefinitionCreateInput) {
  await requireReportWrite(ctx);
  assertValidQueryKey(input.queryKey);
  return createDefinition(ctx.prisma, { ...input, createdBy: ctx.user?.id ?? '' });
}

export async function updateDefinitionService(ctx: RequestContext, id: string, input: ReportDefinitionUpdateInput) {
  await requireReportWrite(ctx);
  const existing = await findDefinitionById(ctx.prisma, id);
  if (!existing) throw new NotFoundError(`Report definition ${id} not found`);
  if (input.queryKey !== undefined) assertValidQueryKey(input.queryKey);
  return updateDefinition(ctx.prisma, id, input);
}

export async function publishDefinitionService(ctx: RequestContext, id: string) {
  await requireReportWrite(ctx);
  const existing = await findDefinitionById(ctx.prisma, id);
  if (!existing) throw new NotFoundError(`Report definition ${id} not found`);
  return publishDefinition(ctx.prisma, id);
}

export async function deleteDefinitionService(ctx: RequestContext, id: string) {
  if (!(await enforce(ctx.user?.roles ?? [], 'report:*', 'admin'))) {
    throw new ForbiddenError('report_admin_denied');
  }
  const existing = await findDefinitionById(ctx.prisma, id);
  if (!existing) throw new NotFoundError(`Report definition ${id} not found`);
  await softDeleteDefinition(ctx.prisma, id);
}

export async function getDefinitionHistoryService(ctx: RequestContext, id: string) {
  await requireReportRead(ctx);
  return listDefinitionHistory(ctx.prisma, id);
}
