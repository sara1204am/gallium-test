import type { Prisma, PrismaClient, service } from '@prisma/client';

type Tx = PrismaClient | Prisma.TransactionClient;

export type ServiceRow = service;

export interface ServiceListParams {
  cursor?: string;
  limit: number;
  search?: string;
}

const nowEpoch = () => Math.floor(Date.now() / 1000);

export function checkCodeExists(tx: Tx, code: string): Promise<boolean> {
  return tx.service.findUnique({ where: { code }, select: { id: true } }).then((r) => r !== null);
}

export function findById(tx: Tx, id: string): Promise<ServiceRow | null> {
  return tx.service.findFirst({ where: { id, softDelete: false } });
}

export function findByCode(tx: Tx, code: string): Promise<ServiceRow | null> {
  return tx.service.findFirst({ where: { code, softDelete: false } });
}

export async function list(
  tx: Tx,
  params: ServiceListParams,
): Promise<{ rows: ServiceRow[]; nextCursor?: string; total: number }> {
  const where: Prisma.serviceWhereInput = {
    softDelete: false,
    ...(params.search
      ? { OR: [{ code: { contains: params.search } }, { name: { contains: params.search } }] }
      : {}),
  };
  const [rows, total] = await Promise.all([
    tx.service.findMany({
      where,
      orderBy: { name: 'asc' },
      take: params.limit + 1,
      ...(params.cursor ? { cursor: { id: params.cursor }, skip: 1 } : {}),
    }),
    tx.service.count({ where }),
  ]);
  let nextCursor: string | undefined;
  if (rows.length > params.limit) nextCursor = rows.pop()!.id;
  return { rows, nextCursor, total };
}

export function create(tx: Tx, data: Prisma.serviceCreateInput): Promise<ServiceRow> {
  return tx.service.create({ data: { ...data, updatedAt: nowEpoch() } });
}

export function update(tx: Tx, id: string, data: Prisma.serviceUpdateInput): Promise<ServiceRow> {
  return tx.service.update({ where: { id }, data: { ...data, updatedAt: nowEpoch() } });
}

export function softDelete(tx: Tx, id: string): Promise<ServiceRow> {
  return tx.service.update({
    where: { id },
    data: { softDelete: true, status: false, updatedAt: nowEpoch() },
  });
}

export async function summary(tx: Tx, id: string): Promise<{ centers: number; activities: number }> {
  const [centers, activities] = await Promise.all([
    tx.center_service.count({ where: { serviceId: id, softDelete: false, status: true } }),
    tx.service_activity.count({ where: { serviceId: id, softDelete: false, status: true } }),
  ]);
  return { centers, activities };
}
