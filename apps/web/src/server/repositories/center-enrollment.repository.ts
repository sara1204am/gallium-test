import type { Prisma, PrismaClient, center_enrollment } from '@prisma/client';

type Tx = PrismaClient | Prisma.TransactionClient;
const nowEpoch = () => Math.floor(Date.now() / 1000);

export type EnrollmentRow = center_enrollment;

export function findById(tx: Tx, id: string): Promise<EnrollmentRow | null> {
  return tx.center_enrollment.findFirst({ where: { id, softDelete: false } });
}

export function findOpen(tx: Tx, beneficiaryId: string, centerId: string): Promise<EnrollmentRow | null> {
  return tx.center_enrollment.findFirst({
    where: { beneficiaryId, centerId, status: 'open', softDelete: false },
  });
}

export function listByBeneficiary(tx: Tx, beneficiaryId: string): Promise<EnrollmentRow[]> {
  // Open first, then most-recent.
  return tx.center_enrollment.findMany({
    where: { beneficiaryId, softDelete: false },
    orderBy: [{ status: 'asc' }, { enrolledAt: 'desc' }],
  });
}

export function countActive(tx: Tx, beneficiaryId: string): Promise<number> {
  return tx.center_enrollment.count({ where: { beneficiaryId, status: 'open', softDelete: false } });
}

export function create(tx: Tx, data: Prisma.center_enrollmentUncheckedCreateInput): Promise<EnrollmentRow> {
  return tx.center_enrollment.create({ data: { ...data, updatedAt: nowEpoch() } });
}

export function update(tx: Tx, id: string, data: Prisma.center_enrollmentUncheckedUpdateInput): Promise<EnrollmentRow> {
  return tx.center_enrollment.update({ where: { id }, data: { ...data, updatedAt: nowEpoch() } });
}
