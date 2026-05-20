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
  kind: string;
  tags: unknown;
  thumbnail: string | null;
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
  kind: true,
  tags: true,
  thumbnail: true,
} as const;

async function enrichCustomQueryTags(
  prisma: PrismaClient,
  rows: ReportDefinitionRow[],
): Promise<ReportDefinitionRow[]> {
  const customRowsToFetch = rows.filter(
    (r) => r.queryKey?.startsWith('custom:') && (!r.tags || (Array.isArray(r.tags) && r.tags.length === 0)),
  );

  if (customRowsToFetch.length === 0) {
    return rows;
  }

  const ids = customRowsToFetch.map((r) => r.queryKey.slice('custom:'.length));
  const customDefs = await prisma.custom_query_definition.findMany({
    where: { id: { in: ids }, softDelete: false },
    select: { id: true, models: true },
  });

  const modelsMap = new Map<string, string[]>();
  for (const def of customDefs) {
    if (Array.isArray(def.models)) {
      modelsMap.set(def.id, def.models as string[]);
    }
  }

  for (const r of rows) {
    if (r.queryKey?.startsWith('custom:') && (!r.tags || (Array.isArray(r.tags) && r.tags.length === 0))) {
      const cid = r.queryKey.slice('custom:'.length);
      const models = modelsMap.get(cid);
      if (models) {
        r.tags = models;
      }
    }
  }

  return rows;
}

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

  const enrichedRows = await enrichCustomQueryTags(prisma, rows);
  return { rows: enrichedRows, nextCursor: hasMore ? rows[rows.length - 1]?.id : undefined, total };
}

export async function findDefinitionById(
  prisma: PrismaClient,
  id: string,
): Promise<ReportDefinitionRow | null> {
  const row = await prisma.report_definition.findFirst({
    where: { id, softDelete: false },
    select: SELECT,
  }) as ReportDefinitionRow | null;

  if (!row) return null;
  const enriched = await enrichCustomQueryTags(prisma, [row]);
  return enriched[0] ?? null;
}

export async function createDefinition(
  prisma: PrismaClient,
  data: { name: string; description?: string; queryKey: string; canvas: unknown; createdBy: string; kind?: string; tags?: string[] },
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
      kind: data.kind ?? 'report',
      tags: data.tags ?? [],
    },
    select: SELECT,
  }) as Promise<ReportDefinitionRow>;
}

export async function updateDefinition(
  prisma: PrismaClient,
  id: string,
  data: { name?: string; description?: string; queryKey?: string; canvas?: unknown; tags?: string[] },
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
        ...(data.tags !== undefined && { tags: data.tags }),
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
