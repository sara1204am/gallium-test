// Services for the 7 monitoring log sources in /admin/logs. Each gates on the
// `log:*` read permission (same as system-log.service), calls its keyset repo
// with from/to coerced to Date, then enriches every row with the resolved
// `actor` ({ id, name, email } | null) so the admin table + detail modal can
// show "M. Bauer" instead of a raw userId. Retention rows carry no actor.
import type { RequestContext } from '../http/context';
import { ForbiddenError } from '../http/errors';
import { enforce } from '../auth/acl';
import { resolveLogActors } from './_actors';
import {
  listAuthLogs,
  listDmsLogs,
  listAiUsageLogs,
  listCommsLogs,
  listLibraryLogs,
  listAnonymizerLogs,
  listRetentionLogs,
} from '../repositories/monitoring-log.repository';

async function requireLogRead(ctx: RequestContext): Promise<void> {
  const roles = ctx.user?.roles ?? [];
  if (!(await enforce(roles, 'log:*', 'read'))) throw new ForbiddenError('forbidden');
}

function toDate(v?: string): Date | undefined {
  return v ? new Date(v) : undefined;
}

export async function listAuthLogsService(
  ctx: RequestContext,
  opts: {
    cursor?: string;
    limit: number;
    userId?: string;
    actionType?: string;
    status?: string;
    from?: string;
    to?: string;
  },
) {
  await requireLogRead(ctx);
  const page = await listAuthLogs(ctx.prisma, {
    ...opts,
    from: toDate(opts.from),
    to: toDate(opts.to),
  });
  const actors = await resolveLogActors(ctx.prisma, page.rows.map((r) => r.userId));
  return {
    rows: page.rows.map((r) => ({ ...r, actor: r.userId ? actors.get(r.userId) ?? null : null })),
    nextCursor: page.nextCursor,
    total: page.total,
  };
}

export async function listDmsLogsService(
  ctx: RequestContext,
  opts: {
    cursor?: string;
    limit: number;
    userId?: string;
    actionType?: string;
    model?: string;
    from?: string;
    to?: string;
  },
) {
  await requireLogRead(ctx);
  const page = await listDmsLogs(ctx.prisma, {
    ...opts,
    from: toDate(opts.from),
    to: toDate(opts.to),
  });
  const actors = await resolveLogActors(ctx.prisma, page.rows.map((r) => r.userId));
  return {
    rows: page.rows.map((r) => ({ ...r, actor: r.userId ? actors.get(r.userId) ?? null : null })),
    nextCursor: page.nextCursor,
    total: page.total,
  };
}

export async function listAiUsageLogsService(
  ctx: RequestContext,
  opts: {
    cursor?: string;
    limit: number;
    userId?: string;
    feature?: string;
    surface?: string;
    status?: string;
    from?: string;
    to?: string;
  },
) {
  await requireLogRead(ctx);
  const page = await listAiUsageLogs(ctx.prisma, {
    ...opts,
    from: toDate(opts.from),
    to: toDate(opts.to),
  });
  const actors = await resolveLogActors(ctx.prisma, page.rows.map((r) => r.userId));
  return {
    rows: page.rows.map((r) => ({ ...r, actor: r.userId ? actors.get(r.userId) ?? null : null })),
    nextCursor: page.nextCursor,
    total: page.total,
  };
}

export async function listCommsLogsService(
  ctx: RequestContext,
  opts: {
    cursor?: string;
    limit: number;
    userId?: string;
    actionType?: string;
    direction?: string;
    from?: string;
    to?: string;
  },
) {
  await requireLogRead(ctx);
  const page = await listCommsLogs(ctx.prisma, {
    ...opts,
    from: toDate(opts.from),
    to: toDate(opts.to),
  });
  const actors = await resolveLogActors(ctx.prisma, page.rows.map((r) => r.userId));
  return {
    rows: page.rows.map((r) => ({ ...r, actor: r.userId ? actors.get(r.userId) ?? null : null })),
    nextCursor: page.nextCursor,
    total: page.total,
  };
}

export async function listLibraryLogsService(
  ctx: RequestContext,
  opts: {
    cursor?: string;
    limit: number;
    userId?: string;
    actionType?: string;
    from?: string;
    to?: string;
  },
) {
  await requireLogRead(ctx);
  const page = await listLibraryLogs(ctx.prisma, {
    ...opts,
    from: toDate(opts.from),
    to: toDate(opts.to),
  });
  const actors = await resolveLogActors(ctx.prisma, page.rows.map((r) => r.userId));
  return {
    rows: page.rows.map((r) => ({ ...r, actor: r.userId ? actors.get(r.userId) ?? null : null })),
    nextCursor: page.nextCursor,
    total: page.total,
  };
}

export async function listAnonymizerLogsService(
  ctx: RequestContext,
  opts: {
    cursor?: string;
    limit: number;
    status?: string;
    entityType?: string;
    from?: string;
    to?: string;
  },
) {
  await requireLogRead(ctx);
  const page = await listAnonymizerLogs(ctx.prisma, {
    ...opts,
    from: toDate(opts.from),
    to: toDate(opts.to),
  });
  const actors = await resolveLogActors(ctx.prisma, page.rows.map((r) => r.requestedBy));
  return {
    rows: page.rows.map((r) => ({
      ...r,
      actor: r.requestedBy ? actors.get(r.requestedBy) ?? null : null,
    })),
    nextCursor: page.nextCursor,
    total: page.total,
  };
}

export async function listRetentionLogsService(
  ctx: RequestContext,
  opts: {
    cursor?: string;
    limit: number;
    policyId?: string;
    from?: string;
    to?: string;
  },
) {
  await requireLogRead(ctx);
  // Retention runs are system-triggered — there is no actor to resolve.
  return listRetentionLogs(ctx.prisma, {
    ...opts,
    from: toDate(opts.from),
    to: toDate(opts.to),
  });
}
