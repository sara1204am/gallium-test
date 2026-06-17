import type { Prisma, PrismaClient, pathway } from '@prisma/client';

type Tx = PrismaClient | Prisma.TransactionClient;

export type PathwayRow = pathway;

export interface PathwayListParams {
  cursor?: string;
  limit: number;
  search?: string;
}

const nowEpoch = () => Math.floor(Date.now() / 1000);

export function checkCodeExists(tx: Tx, code: string): Promise<boolean> {
  return tx.pathway.findUnique({ where: { code }, select: { id: true } }).then((r) => r !== null);
}

export function findById(tx: Tx, id: string): Promise<PathwayRow | null> {
  return tx.pathway.findFirst({ where: { id, softDelete: false } });
}

export async function list(
  tx: Tx,
  params: PathwayListParams,
): Promise<{ rows: PathwayRow[]; nextCursor?: string; total: number }> {
  const where: Prisma.pathwayWhereInput = {
    softDelete: false,
    ...(params.search
      ? { OR: [{ code: { contains: params.search } }, { name: { contains: params.search } }] }
      : {}),
  };
  const [rows, total] = await Promise.all([
    tx.pathway.findMany({
      where,
      orderBy: { name: 'asc' },
      take: params.limit + 1,
      ...(params.cursor ? { cursor: { id: params.cursor }, skip: 1 } : {}),
    }),
    tx.pathway.count({ where }),
  ]);
  let nextCursor: string | undefined;
  if (rows.length > params.limit) nextCursor = rows.pop()!.id;
  return { rows, nextCursor, total };
}

export function create(tx: Tx, data: Prisma.pathwayCreateInput): Promise<PathwayRow> {
  return tx.pathway.create({ data: { ...data, updatedAt: nowEpoch() } });
}

export function update(tx: Tx, id: string, data: Prisma.pathwayUpdateInput): Promise<PathwayRow> {
  return tx.pathway.update({ where: { id }, data: { ...data, updatedAt: nowEpoch() } });
}

export function softDelete(tx: Tx, id: string): Promise<PathwayRow> {
  return tx.pathway.update({
    where: { id },
    data: { softDelete: true, status: false, updatedAt: nowEpoch() },
  });
}
