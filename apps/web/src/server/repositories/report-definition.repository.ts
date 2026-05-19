import type { PrismaClient } from '@prisma/client';

export type ReportDefinitionRow = {
  id: string;
  name: string;
  description: string | null;
  queryKey: string;
  canvas: unknown;
  status: string;
  version: number;
  createdBy: string;
  createdAt: Date;
  updatedAt: number;
  softDelete: boolean;
};

export type ReportDefinitionHistoryRow = {
  id: string;
  definitionId: string;
  name: string;
  canvas: unknown;
  version: number;
  savedBy: string;
  savedAt: Date;
};

const SELECT = {
  id: true,
  name: true,
  description: true,
  queryKey: true,
  canvas: true,
  status: true,
  version: true,
  createdBy: true,
  createdAt: true,
  updatedAt: true,
  softDelete: true,
} as const;

export async function listDefinitions(
  prisma: PrismaClient,
  opts: { cursor?: string; limit?: number; status?: string },
): Promise<{ rows: ReportDefinitionRow[]; nextCursor?: string; total: number }> {
  const limit = Math.min(opts.limit ?? 25, 100);
  const where = {
    softDelete: false,
    ...(opts.status ? { status: opts.status } : {}),
  };
  const [rows, total] = await Promise.all([
    prisma.report_definition.findMany({
      where: opts.cursor ? { ...where, id: { gt: opts.cursor } } : where,
      select: SELECT,
      orderBy: { createdAt: 'desc' },
      take: limit + 1,
    }) as Promise<ReportDefinitionRow[]>,
    prisma.report_definition.count({ where }),
  ]);
  const hasMore = rows.length > limit;
  if (hasMore) rows.pop();
  return { rows, nextCursor: hasMore ? rows[rows.length - 1]?.id : undefined, total };
}

export async function findDefinitionById(
  prisma: PrismaClient,
  id: string,
): Promise<ReportDefinitionRow | null> {
  return prisma.report_definition.findFirst({
    where: { id, softDelete: false },
    select: SELECT,
  }) as Promise<ReportDefinitionRow | null>;
}

export async function createDefinition(
  prisma: PrismaClient,
  data: { name: string; description?: string; queryKey: string; canvas: unknown; createdBy: string },
): Promise<ReportDefinitionRow> {
  return prisma.report_definition.create({
    data: {
      name: data.name,
      description: data.description,
      queryKey: data.queryKey,
      canvas: data.canvas as never,
      status: 'draft',
      version: 1,
      createdBy: data.createdBy,
      updatedAt: Date.now(),
    },
    select: SELECT,
  }) as Promise<ReportDefinitionRow>;
}

export async function updateDefinition(
  prisma: PrismaClient,
  id: string,
  data: { name?: string; description?: string; queryKey?: string; canvas?: unknown },
): Promise<ReportDefinitionRow> {
  return prisma.$transaction(async (tx) => {
    const current = await tx.report_definition.findFirstOrThrow({ where: { id } });
    await tx.report_definition_h.create({
      data: {
        definitionId: id,
        name: current.name,
        canvas: current.canvas as never,
        version: current.version,
        savedBy: current.createdBy,
      },
    });
    return tx.report_definition.update({
      where: { id },
      data: {
        ...(data.name !== undefined && { name: data.name }),
        ...(data.description !== undefined && { description: data.description }),
        ...(data.queryKey !== undefined && { queryKey: data.queryKey }),
        ...(data.canvas !== undefined && { canvas: data.canvas as never }),
        version: { increment: 1 },
        updatedAt: Date.now(),
      },
      select: SELECT,
    }) as Promise<ReportDefinitionRow>;
  });
}

export async function publishDefinition(
  prisma: PrismaClient,
  id: string,
): Promise<ReportDefinitionRow> {
  return prisma.report_definition.update({
    where: { id },
    data: { status: 'published', updatedAt: Date.now() },
    select: SELECT,
  }) as Promise<ReportDefinitionRow>;
}

export async function softDeleteDefinition(prisma: PrismaClient, id: string): Promise<void> {
  await prisma.report_definition.update({
    where: { id },
    data: { softDelete: true, updatedAt: Date.now() },
  });
}

export async function listDefinitionHistory(
  prisma: PrismaClient,
  definitionId: string,
): Promise<ReportDefinitionHistoryRow[]> {
  return prisma.report_definition_h.findMany({
    where: { definitionId },
    orderBy: { savedAt: 'desc' },
  }) as unknown as ReportDefinitionHistoryRow[];
}
