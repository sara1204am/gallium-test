import type { RequestContext } from '../http/context';
import { ForbiddenError } from '../http/errors';
import { enforce } from '../auth/acl';
import { resolveOfficeScope } from '../auth/office-scope';

async function scope(ctx: RequestContext) {
  if (!(await enforce(ctx.user?.roles ?? [], 'ai:*', 'read'))) throw new ForbiddenError('ai_usage_read_denied');
  // Non-admins are limited to their office's usage rows.
  return resolveOfficeScope(ctx, 'ai:*');
}

export interface AiUsageTotals {
  calls: number;
  inputTokens: number;
  outputTokens: number;
  byFeature: Array<{ feature: string; calls: number; inputTokens: number; outputTokens: number }>;
}

export async function aiUsageTotalsService(ctx: RequestContext): Promise<AiUsageTotals> {
  const officeIds = await scope(ctx);
  const where = officeIds ? { officeId: { in: officeIds } } : {};

  const [agg, grouped] = await Promise.all([
    ctx.prisma.ai_prompt_log.aggregate({ where, _count: { _all: true }, _sum: { inputTokens: true, outputTokens: true } }),
    ctx.prisma.ai_prompt_log.groupBy({
      by: ['feature'],
      where,
      _count: { _all: true },
      _sum: { inputTokens: true, outputTokens: true },
      orderBy: { _count: { feature: 'desc' } },
    }),
  ]);

  return {
    calls: agg._count._all,
    inputTokens: agg._sum.inputTokens ?? 0,
    outputTokens: agg._sum.outputTokens ?? 0,
    byFeature: grouped.map((g) => ({
      feature: g.feature,
      calls: g._count._all,
      inputTokens: g._sum.inputTokens ?? 0,
      outputTokens: g._sum.outputTokens ?? 0,
    })),
  };
}

export async function aiUsageLogService(ctx: RequestContext, cursor: string | undefined, limit: number) {
  const officeIds = await scope(ctx);
  const where = officeIds ? { officeId: { in: officeIds } } : {};
  const rows = await ctx.prisma.ai_prompt_log.findMany({
    where,
    orderBy: { createdAt: 'desc' },
    take: limit + 1,
    ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
  });
  let nextCursor: string | undefined;
  if (rows.length > limit) nextCursor = rows.pop()!.id;
  return { rows, nextCursor };
}
