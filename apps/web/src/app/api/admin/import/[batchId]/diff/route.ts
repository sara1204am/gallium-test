import { z } from 'zod';
import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { ForbiddenError, NotFoundError } from '@/server/http/errors';
import { enforce } from '@/server/auth/acl';
import { computeRowDiff } from '@/server/services/data-import-diff.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const diffQuerySchema = z.object({
  cursor: z.string().max(50).optional(),
  limit: z.coerce.number().int().min(1).max(200).default(50),
  // Query value is a string; transform to a real boolean so `!input.recompute`
  // works (otherwise `'false'` is truthy and the stored-diff path is unreachable).
  recompute: z
    .enum(['true', 'false'])
    .default('false')
    .transform((v) => v === 'true'),
});

export const GET = withAuth<{ batchId: string }>(async ({ req, ctx, claims, params }) => {
  const { batchId } = params;

  const batch = await ctx.prisma.data_import_batch.findUnique({ where: { id: batchId } });
  if (!batch) throw new NotFoundError('batch_not_found');
  if (batch.userId !== claims.sub) throw new ForbiddenError('not_owner');

  if (!(await enforce(claims.roles, `data_import:${batch.entityType}`, 'read'))) {
    throw new ForbiddenError('data_import_read_denied');
  }

  const input = diffQuerySchema.parse({
    cursor: req.nextUrl.searchParams.get('cursor') ?? undefined,
    limit: req.nextUrl.searchParams.get('limit') ?? undefined,
    recompute: req.nextUrl.searchParams.get('recompute') ?? undefined,
  });

  const where: Record<string, unknown> = { batchId, operation: 'UPDATE' };
  if (input.cursor) {
    where.id = { gt: input.cursor };
  }

  const rows = await ctx.prisma.data_import_row.findMany({
    where,
    select: { id: true, rowIndex: true, entityId: true, rawData: true, diffJson: true },
    orderBy: { id: 'asc' },
    take: input.limit + 1,
  });

  const hasMore = rows.length > input.limit;
  const items = hasMore ? rows.slice(0, input.limit) : rows;

  if (!input.recompute) {
    return json({
      diffs: items.map((r) => ({
        rowId: r.id,
        rowIndex: r.rowIndex,
        entityId: r.entityId,
        diff: (r.diffJson as Record<string, { from: unknown; to: unknown }> | null) ?? {},
      })),
      nextCursor: hasMore ? items[items.length - 1]?.id ?? null : null,
    });
  }

  return json({
    diffs: items.map((r) => ({
      rowId: r.id,
      rowIndex: r.rowIndex,
      entityId: r.entityId,
      diff: computeRowDiff(null, (r.rawData as Record<string, unknown>) ?? {}),
    })),
    nextCursor: hasMore ? items[items.length - 1]?.id ?? null : null,
  });
}, { csrf: false });
