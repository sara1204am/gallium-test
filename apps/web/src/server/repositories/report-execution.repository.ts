import type { PrismaClient } from '@prisma/client';

export type ExecutionRow = {
  id: string;
  templateId: string;
  userId: string;
  params: unknown;
  format: string;
  rowCount: number | null;
  durationMs: number | null;
  createdAt: Date;
  template: { name: string } | null;
};

export async function findExecutions(
  prisma: PrismaClient,
  opts: {
    cursor?: string;
    limit?: number;
    templateId?: string;
    userId?: string;
    from?: Date;
    to?: Date;
  },
): Promise<{ items: ExecutionRow[]; nextCursor: string | null; total: number }> {
  const limit = Math.min(opts.limit ?? 50, 100);
  const where = {
    ...(opts.templateId ? { templateId: opts.templateId } : {}),
    ...(opts.userId ? { userId: opts.userId } : {}),
    ...((opts.from || opts.to)
      ? { createdAt: { ...(opts.from ? { gte: opts.from } : {}), ...(opts.to ? { lte: opts.to } : {}) } }
      : {}),
  };

  const [total, items] = await prisma.$transaction([
    prisma.report_execution.count({ where }),
    prisma.report_execution.findMany({
      where,
      select: {
        id: true,
        templateId: true,
        userId: true,
        params: true,
        format: true,
        rowCount: true,
        durationMs: true,
        createdAt: true,
        template: { select: { name: true } },
      },
      orderBy: { createdAt: 'desc' },
      take: limit + 1,
      ...(opts.cursor ? { cursor: { id: opts.cursor }, skip: 1 } : {}),
    }),
  ]);

  const hasMore = items.length > limit;
  const page = hasMore ? items.slice(0, limit) : items;
  return {
    items: page as ExecutionRow[],
    nextCursor: hasMore ? (page[page.length - 1]?.id ?? null) : null,
    total,
  };
}
