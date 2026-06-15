import type { RequestContext } from '../http/context';
import { ForbiddenError } from '../http/errors';
import { enforce } from '../auth/acl';
import { decodeFilterParam, parseSort } from '../http/schemas/list-query';
import type { AuditLogListQuery } from '../http/schemas/logs';
import {
  listSystemLogs,
  listAuditLogs,
  listAppLogs,
} from '../repositories/system-log.repository';

async function requireLogRead(ctx: RequestContext): Promise<void> {
  const roles = ctx.user?.roles ?? [];
  if (!(await enforce(roles, 'log:*', 'read'))) throw new ForbiddenError('forbidden');
}

export async function listSystemLogsService(
  ctx: RequestContext,
  opts: {
    cursor?: string;
    limit: number;
    userId?: string;
    endpoint?: string;
    statusCode?: number;
    actionType?: string;
    from?: string;
    to?: string;
  },
) {
  await requireLogRead(ctx);
  return listSystemLogs(ctx.prisma, {
    ...opts,
    from: opts.from ? new Date(opts.from) : undefined,
    to: opts.to ? new Date(opts.to) : undefined,
  });
}

/**
 * List audit access logs via the shared Entity List Toolkit (keyset pagination +
 * filter-group translation). The audit log is read-only/append-only with no
 * office scope, so it keeps its own `log:*` read gate (instead of the office-aware
 * `createListService`) and feeds the toolkit repo via `parseSort` + `decodeFilterParam`.
 */
export async function listAuditLogsService(
  ctx: RequestContext,
  query: AuditLogListQuery,
) {
  await requireLogRead(ctx);
  return listAuditLogs(ctx.prisma, {
    cursor: query.cursor,
    limit: query.limit,
    sort: parseSort(query.sort),
    filterGroups: decodeFilterParam(query.filter),
    filters: {
      userId: query.userId,
      logType: query.logType,
      from: query.from ? new Date(query.from) : undefined,
      to: query.to ? new Date(query.to) : undefined,
    },
  });
}

export async function listAppLogsService(
  ctx: RequestContext,
  opts: {
    cursor?: string;
    limit: number;
    userId?: string;
    module?: string;
    level?: string;
    from?: string;
    to?: string;
  },
) {
  await requireLogRead(ctx);
  return listAppLogs(ctx.prisma, {
    ...opts,
    from: opts.from ? new Date(opts.from) : undefined,
    to: opts.to ? new Date(opts.to) : undefined,
  });
}
