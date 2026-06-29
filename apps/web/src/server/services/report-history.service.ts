import type { Prisma } from '@prisma/client';
import { prisma } from '@/server/prisma';

export interface HistoryFilters {
  userId: string;
  templateId?: string;
  status?: string;
  engine?: string;
  dateFrom?: Date;
  dateTo?: Date;
  cursor?: string;
  limit?: number;
}

export async function listGeneratedReports(filters: HistoryFilters) {
  const { userId, templateId, status, engine, dateFrom, dateTo, cursor, limit = 25 } = filters;

  const where: Prisma.GeneratedReportWhereInput = {
    requestedBy: userId,
    ...(templateId ? { templateId } : {}),
    ...(status ? { status } : {}),
    ...(engine ? { engine } : {}),
    ...(dateFrom || dateTo
      ? {
          createdAt: {
            ...(dateFrom ? { gte: dateFrom } : {}),
            ...(dateTo ? { lte: dateTo } : {}),
          },
        }
      : {}),
  };

  const rows = await prisma.generatedReport.findMany({
    where,
    select: {
      id: true,
      templateId: true,
      jobId: true,
      status: true,
      params: true,
      output: true,
      engine: true,
      filePath: true,
      fileSize: true,
      pageCount: true,
      hash: true,
      signedAt: true,
      errorMessage: true,
      isLocal: true,
      createdAt: true,
      template: { select: { name: true, slug: true } },
    },
    orderBy: { createdAt: 'desc' },
    take: limit + 1,
    ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
  });

  const hasMore = rows.length > limit;
  const items = hasMore ? rows.slice(0, limit) : rows;
  return {
    items,
    nextCursor: hasMore ? items[items.length - 1]?.id : undefined,
    total: await prisma.generatedReport.count({ where }),
  };
}

export async function getGeneratedReport(id: string, userId: string) {
  const report = await prisma.generatedReport.findFirst({
    where: { id, requestedBy: userId },
    include: { template: { select: { name: true, slug: true } } },
  });
  return report;
}
