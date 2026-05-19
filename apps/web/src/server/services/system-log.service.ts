import type { RequestContext } from '../http/context';
import { ForbiddenError } from '../http/errors';
import { enforce } from '../auth/acl';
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

export async function listAuditLogsService(
  ctx: RequestContext,
  opts: {
    cursor?: string;
    limit: number;
    userId?: string;
    logType?: string;
    from?: string;
    to?: string;
  },
) {
  await requireLogRead(ctx);
  return listAuditLogs(ctx.prisma, {
    ...opts,
    from: opts.from ? new Date(opts.from) : undefined,
    to: opts.to ? new Date(opts.to) : undefined,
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
