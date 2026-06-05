import type { PrismaClient } from '@prisma/client';

// Per-user pinned rows for a DataBrowser module (Spec B FN2). Private to the
// user; reordered by `position`.

export type PinnedRowRow = {
  id: string;
  userId: string;
  moduleId: string;
  rowId: string;
  position: number;
  createdAt: Date;
};

export async function listPinnedRows(
  prisma: PrismaClient,
  userId: string,
  moduleId: string,
): Promise<PinnedRowRow[]> {
  return prisma.pinned_row.findMany({
    where: { userId, moduleId },
    orderBy: { position: 'asc' },
  }) as unknown as PinnedRowRow[];
}

export async function countPinnedRows(
  prisma: PrismaClient,
  userId: string,
  moduleId: string,
): Promise<number> {
  return prisma.pinned_row.count({ where: { userId, moduleId } });
}

/** Pin a row (idempotent on the unique (userId, moduleId, rowId)). */
export async function pinRow(
  prisma: PrismaClient,
  input: { userId: string; moduleId: string; rowId: string; position?: number },
): Promise<PinnedRowRow> {
  const position = input.position ?? (await countPinnedRows(prisma, input.userId, input.moduleId));
  return prisma.pinned_row.upsert({
    where: {
      userId_moduleId_rowId: { userId: input.userId, moduleId: input.moduleId, rowId: input.rowId },
    },
    update: {},
    create: { userId: input.userId, moduleId: input.moduleId, rowId: input.rowId, position },
  }) as unknown as PinnedRowRow;
}

export async function unpinRow(
  prisma: PrismaClient,
  userId: string,
  moduleId: string,
  rowId: string,
): Promise<void> {
  await prisma.pinned_row.deleteMany({ where: { userId, moduleId, rowId } });
}

/** Persist a new pin order; `orderedRowIds` is the desired top-to-bottom order. */
export async function reorderPinnedRows(
  prisma: PrismaClient,
  userId: string,
  moduleId: string,
  orderedRowIds: string[],
): Promise<void> {
  await prisma.$transaction(
    orderedRowIds.map((rowId, index) =>
      prisma.pinned_row.updateMany({ where: { userId, moduleId, rowId }, data: { position: index } }),
    ),
  );
}
