import { z } from 'zod';
import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { ForbiddenError } from '@/server/http/errors';
import { enforce } from '@/server/auth/acl';
import { resolveOfficeScope, narrowOfficeScope } from '@/server/auth/office-scope';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const querySchema = z.object({
  days: z.coerce.number().int().min(1).max(365).default(30),
  officeId: z.string().max(50).optional(),
});

export const GET = withAuth(async ({ req, ctx, claims }) => {
  if (!(await enforce(claims.roles, 'data_import:ai_usage', 'read'))) {
    throw new ForbiddenError('ai_usage_read_denied');
  }

  const input = querySchema.parse({
    days: req.nextUrl.searchParams.get('days') ?? undefined,
    officeId: req.nextUrl.searchParams.get('officeId') ?? undefined,
  });

  const scope = await resolveOfficeScope(ctx, 'data_import:ai_usage');
  const officeIds = narrowOfficeScope(scope, input.officeId ?? null);

  const since = new Date(Date.now() - input.days * 86400 * 1000);

  const where: Record<string, unknown> = {
    surface: 'data_import',
    createdAt: { gte: since },
  };
  if (officeIds !== undefined) {
    if (officeIds.length === 0) {
      return json({ days: input.days, totalCalls: 0, totalInputTokens: 0, totalOutputTokens: 0, byFeature: [] });
    }
    where.officeId = { in: officeIds };
  }

  const [totals, byFeature] = await Promise.all([
    ctx.prisma.ai_prompt_log.aggregate({
      where,
      _count: { _all: true },
      _sum: { inputTokens: true, outputTokens: true },
    }),
    ctx.prisma.ai_prompt_log.groupBy({
      by: ['feature', 'model', 'status'],
      where,
      _count: { _all: true },
      _sum: { inputTokens: true, outputTokens: true },
    }),
  ]);

  return json({
    days: input.days,
    totalCalls: totals._count._all,
    totalInputTokens: totals._sum.inputTokens ?? 0,
    totalOutputTokens: totals._sum.outputTokens ?? 0,
    byFeature: byFeature.map((row) => ({
      feature: row.feature,
      model: row.model,
      status: row.status,
      calls: row._count._all,
      inputTokens: row._sum.inputTokens ?? 0,
      outputTokens: row._sum.outputTokens ?? 0,
    })),
  });
}, { csrf: false });
