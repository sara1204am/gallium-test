// entity-log.service: read-only listing of entity_audit_log rows for admins.
// Casbin enforcement matches system-log.service (log:* / read).
import type { RequestContext } from '../http/context';
import { ForbiddenError } from '../http/errors';
import { enforce } from '../auth/acl';
import { resolveLogActors } from './_actors';

async function requireLogRead(ctx: RequestContext): Promise<void> {
  const roles = ctx.user?.roles ?? [];
  if (!(await enforce(roles, 'log:*', 'read'))) throw new ForbiddenError('forbidden');
}

export async function listEntityLogsService(
  ctx: RequestContext,
  opts: {
    cursor?: string;
    limit: number;
    userId?: string;
    model?: string;
    entityId?: string;
    operation?: string;
    from?: string;
    to?: string;
  },
) {
  await requireLogRead(ctx);
  const from = opts.from ? new Date(opts.from) : undefined;
  const to = opts.to ? new Date(opts.to) : undefined;

  const where = {
    ...(opts.userId ? { userId: opts.userId } : {}),
    ...(opts.model ? { model: opts.model } : {}),
    ...(opts.entityId ? { entityId: opts.entityId } : {}),
    ...(opts.operation ? { operation: opts.operation } : {}),
    ...((from || to)
      ? {
          createdAt: {
            ...(from ? { gte: from } : {}),
            ...(to ? { lte: to } : {}),
          },
        }
      : {}),
  };

  const [rows, total] = await Promise.all([
    ctx.prisma.entity_audit_log.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      take: opts.limit + 1,
      ...(opts.cursor ? { cursor: { id: opts.cursor }, skip: 1 } : {}),
    }),
    ctx.prisma.entity_audit_log.count({ where }),
  ]);

  const hasMore = rows.length > opts.limit;
  const page = hasMore ? rows.slice(0, opts.limit) : rows;
  const actors = await resolveLogActors(ctx.prisma, page.map((r) => r.userId));
  return {
    rows: page.map((r) => ({ ...r, actor: r.userId ? actors.get(r.userId) ?? null : null })),
    nextCursor: hasMore ? (page[page.length - 1]?.id ?? null) : null,
    total,
  };
}
