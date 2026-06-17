import type { Prisma, PrismaClient, activity } from '@prisma/client';

type Tx = PrismaClient | Prisma.TransactionClient;

export type ActivityRow = activity;

export interface ActivityListParams {
  cursor?: string;
  limit: number;
  search?: string;
}

const nowEpoch = () => Math.floor(Date.now() / 1000);

export function checkCodeExists(tx: Tx, code: string): Promise<boolean> {
  return tx.activity.findUnique({ where: { code }, select: { id: true } }).then((r) => r !== null);
}

export function findById(tx: Tx, id: string): Promise<ActivityRow | null> {
  return tx.activity.findFirst({ where: { id, softDelete: false } });
}

export function findByCode(tx: Tx, code: string): Promise<ActivityRow | null> {
  return tx.activity.findFirst({ where: { code, softDelete: false } });
}

export async function list(
  tx: Tx,
  params: ActivityListParams,
): Promise<{ rows: ActivityRow[]; nextCursor?: string; total: number }> {
  const where: Prisma.activityWhereInput = {
    softDelete: false,
    ...(params.search
      ? { OR: [{ code: { contains: params.search } }, { name: { contains: params.search } }] }
      : {}),
  };
  const [rows, total] = await Promise.all([
    tx.activity.findMany({
      where,
      orderBy: { name: 'asc' },
      take: params.limit + 1,
      ...(params.cursor ? { cursor: { id: params.cursor }, skip: 1 } : {}),
    }),
    tx.activity.count({ where }),
  ]);
  let nextCursor: string | undefined;
  if (rows.length > params.limit) nextCursor = rows.pop()!.id;
  return { rows, nextCursor, total };
}

export function create(tx: Tx, data: Prisma.activityCreateInput): Promise<ActivityRow> {
  return tx.activity.create({ data: { ...data, updatedAt: nowEpoch() } });
}

export function update(tx: Tx, id: string, data: Prisma.activityUpdateInput): Promise<ActivityRow> {
  return tx.activity.update({ where: { id }, data: { ...data, updatedAt: nowEpoch() } });
}

export function softDelete(tx: Tx, id: string): Promise<ActivityRow> {
  return tx.activity.update({
    where: { id },
    data: { softDelete: true, status: false, updatedAt: nowEpoch() },
  });
}

export async function summary(tx: Tx, id: string): Promise<{ services: number }> {
  const services = await tx.service_activity.count({
    where: { activityId: id, softDelete: false, status: true },
  });
  return { services };
}
