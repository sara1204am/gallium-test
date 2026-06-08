/**
 * AI Reports repository — Phase 4. Persists alongside `translation_ai_report`
 * rows written by `check-*` worker handlers + sync `check-glossary` /
 * `check-lengths` services.
 */
import type { Prisma, PrismaClient } from '@prisma/client';

export interface ListLatestArgs {
  /** Optional filter — when set, only returns reports for this exact checkType. */
  checkType?: string;
}

/**
 * Latest report per checkType. Built with a subquery via Prisma's groupBy ->
 * findMany pattern (Prisma has no `DISTINCT ON`).
 */
export async function listLatestPerCheckType(
  prisma: PrismaClient | Prisma.TransactionClient,
) {
  const grouped = await prisma.translation_ai_report.groupBy({
    by: ['checkType'],
    _max: { ranAt: true },
  });
  if (grouped.length === 0) return [];
  const ranAtByType = new Map<string, Date>();
  for (const g of grouped) {
    if (g._max.ranAt) ranAtByType.set(g.checkType, g._max.ranAt);
  }
  const ors: Prisma.translation_ai_reportWhereInput[] = [];
  for (const [type, ranAt] of ranAtByType.entries()) {
    ors.push({ checkType: type, ranAt });
  }
  if (ors.length === 0) return [];
  return prisma.translation_ai_report.findMany({
    where: { OR: ors },
    orderBy: { ranAt: 'desc' },
  });
}

export function getReport(prisma: PrismaClient | Prisma.TransactionClient, id: string) {
  return prisma.translation_ai_report.findUnique({ where: { id } });
}

export function listByCheckType(
  prisma: PrismaClient | Prisma.TransactionClient,
  checkType: string,
  limit = 20,
) {
  return prisma.translation_ai_report.findMany({
    where: { checkType },
    orderBy: { ranAt: 'desc' },
    take: limit,
  });
}
