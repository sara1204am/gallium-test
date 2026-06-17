import type { Prisma, PrismaClient, center } from '@prisma/client';

type Tx = PrismaClient | Prisma.TransactionClient;

export type CenterRow = center;

export interface CenterListParams {
  cursor?: string;
  limit: number;
  search?: string;
}

const nowEpoch = () => Math.floor(Date.now() / 1000);

export function checkCodeExists(tx: Tx, code: string): Promise<boolean> {
  return tx.center.findUnique({ where: { code }, select: { id: true } }).then((r) => r !== null);
}

export function findById(tx: Tx, id: string): Promise<CenterRow | null> {
  return tx.center.findFirst({ where: { id, softDelete: false } });
}

export function findByCode(tx: Tx, code: string): Promise<CenterRow | null> {
  return tx.center.findFirst({ where: { code, softDelete: false } });
}

export async function list(
  tx: Tx,
  params: CenterListParams,
): Promise<{ rows: CenterRow[]; nextCursor?: string; total: number }> {
  const where: Prisma.centerWhereInput = {
    softDelete: false,
    ...(params.search
      ? { OR: [{ code: { contains: params.search } }, { name: { contains: params.search } }] }
      : {}),
  };
  const [rows, total] = await Promise.all([
    tx.center.findMany({
      where,
      orderBy: { name: 'asc' },
      take: params.limit + 1,
      ...(params.cursor ? { cursor: { id: params.cursor }, skip: 1 } : {}),
    }),
    tx.center.count({ where }),
  ]);
  let nextCursor: string | undefined;
  if (rows.length > params.limit) nextCursor = rows.pop()!.id;
  return { rows, nextCursor, total };
}

export function create(tx: Tx, data: Prisma.centerCreateInput): Promise<CenterRow> {
  return tx.center.create({ data: { ...data, updatedAt: nowEpoch() } });
}

export function update(tx: Tx, id: string, data: Prisma.centerUpdateInput): Promise<CenterRow> {
  return tx.center.update({ where: { id }, data: { ...data, updatedAt: nowEpoch() } });
}

export function softDelete(tx: Tx, id: string): Promise<CenterRow> {
  return tx.center.update({
    where: { id },
    data: { softDelete: true, status: false, updatedAt: nowEpoch() },
  });
}

export async function summary(tx: Tx, id: string): Promise<{ services: number; offices: number }> {
  const [services, offices] = await Promise.all([
    tx.center_service.count({ where: { centerId: id, softDelete: false, status: true } }),
    tx.office_center.count({ where: { centerId: id, softDelete: false, status: true } }),
  ]);
  return { services, offices };
}
