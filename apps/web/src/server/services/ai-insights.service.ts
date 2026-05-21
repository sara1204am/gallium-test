// ai-insights.service: returns the most recent nightly AI log-insights record.
// Casbin enforcement matches system-log.service (log:* / read).
import type { RequestContext } from '../http/context';
import { ForbiddenError } from '../http/errors';
import { enforce } from '../auth/acl';

async function requireLogRead(ctx: RequestContext): Promise<void> {
  const roles = ctx.user?.roles ?? [];
  if (!(await enforce(roles, 'log:*', 'read'))) throw new ForbiddenError('forbidden');
}

export interface LatestAiInsightRow {
  id: string;
  createdAt: Date;
  module: string;
  actionType: string;
  level: string | null;
  metadata: unknown;
}

export async function getLatestAiInsight(
  ctx: RequestContext,
): Promise<{ insight: LatestAiInsightRow | null }> {
  await requireLogRead(ctx);
  const row = await ctx.prisma.unified_application_log.findFirst({
    where: { module: 'ai-insights', actionType: 'nightly-analysis' },
    orderBy: { createdAt: 'desc' },
    select: {
      id: true,
      createdAt: true,
      module: true,
      actionType: true,
      level: true,
      metadata: true,
    },
  });
  return { insight: row };
}
