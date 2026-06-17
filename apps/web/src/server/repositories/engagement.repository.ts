import type { Prisma, PrismaClient, engagement } from '@prisma/client';

type Tx = PrismaClient | Prisma.TransactionClient;
const nowEpoch = () => Math.floor(Date.now() / 1000);

export type EngagementRow = engagement;

export function findById(tx: Tx, id: string): Promise<EngagementRow | null> {
  return tx.engagement.findFirst({ where: { id, softDelete: false } });
}

export function findOpen(tx: Tx, beneficiaryId: string, pathwayId: string): Promise<EngagementRow | null> {
  return tx.engagement.findFirst({
    where: { beneficiaryId, pathwayId, engagementStatus: 'open', softDelete: false },
  });
}

export function listByBeneficiary(tx: Tx, beneficiaryId: string): Promise<EngagementRow[]> {
  return tx.engagement.findMany({
    where: { beneficiaryId, softDelete: false },
    orderBy: [{ engagementStatus: 'asc' }, { subscribedAt: 'desc' }],
  });
}

export function create(tx: Tx, data: Prisma.engagementUncheckedCreateInput): Promise<EngagementRow> {
  return tx.engagement.create({ data: { ...data, updatedAt: nowEpoch() } });
}

export function update(tx: Tx, id: string, data: Prisma.engagementUncheckedUpdateInput): Promise<EngagementRow> {
  return tx.engagement.update({ where: { id }, data: { ...data, updatedAt: nowEpoch() } });
}
