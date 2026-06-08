/**
 * translation_change repository — Phase 2.
 *
 * Append-only audit log of every value mutation, publish, restore, etc.
 * Two list paths: per-key (for the EditPanel history tab) and global (for
 * `/admin/translations/history` with filters).
 */
import type { ChangeType, Prisma, PrismaClient } from '@prisma/client';

export type Tx = PrismaClient | Prisma.TransactionClient;

export interface ListHistoryParams {
  page: number;
  pageSize: number;
  keyId?: string;
  languageId?: string;
  changeType?: ChangeType;
  dateFrom?: Date;
  dateTo?: Date;
}

function buildWhere(p: ListHistoryParams): Prisma.translation_changeWhereInput {
  const where: Prisma.translation_changeWhereInput = {};
  if (p.keyId) where.keyId = p.keyId;
  if (p.languageId) where.languageId = p.languageId;
  if (p.changeType) where.changeType = p.changeType;
  if (p.dateFrom || p.dateTo) {
    where.createdAt = {
      ...(p.dateFrom ? { gte: p.dateFrom } : {}),
      ...(p.dateTo ? { lte: p.dateTo } : {}),
    };
  }
  return where;
}

export async function list(tx: Tx, params: ListHistoryParams) {
  const where = buildWhere(params);
  const skip = (params.page - 1) * params.pageSize;
  const [rows, total] = await Promise.all([
    tx.translation_change.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      include: {
        key: { select: { id: true, keyPath: true } },
        language: { select: { id: true, code: true, name: true } },
      },
      skip,
      take: params.pageSize,
    }),
    tx.translation_change.count({ where }),
  ]);
  return { rows, total };
}

export function getById(tx: Tx, id: string) {
  return tx.translation_change.findUnique({
    where: { id },
    include: {
      key: { select: { id: true, keyPath: true } },
      language: { select: { id: true, code: true, name: true } },
    },
  });
}

export function getByKey(tx: Tx, keyId: string, limit = 50) {
  return tx.translation_change.findMany({
    where: { keyId },
    orderBy: { createdAt: 'desc' },
    include: { language: { select: { code: true, name: true } } },
    take: limit,
  });
}

export function create(tx: Tx, data: Prisma.translation_changeUncheckedCreateInput) {
  return tx.translation_change.create({ data });
}

export function createMany(tx: Tx, data: Prisma.translation_changeUncheckedCreateInput[]) {
  if (data.length === 0) return Promise.resolve({ count: 0 });
  return tx.translation_change.createMany({ data });
}
