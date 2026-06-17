import type { Prisma, PrismaClient } from '@prisma/client';

type Tx = PrismaClient | Prisma.TransactionClient;

const withAuthor = { author: { select: { firstName: true, lastName: true } } };

export type EnrollmentNoteRow = Prisma.enrollment_noteGetPayload<{ include: typeof withAuthor }>;

export function findById(tx: Tx, id: string): Promise<EnrollmentNoteRow | null> {
  return tx.enrollment_note.findFirst({ where: { id, softDelete: false }, include: withAuthor });
}

export function listByEnrollment(tx: Tx, enrollmentId: string): Promise<EnrollmentNoteRow[]> {
  return tx.enrollment_note.findMany({
    where: { enrollmentId, softDelete: false },
    orderBy: { createdAt: 'desc' },
    include: withAuthor,
  });
}

export function listByBeneficiary(tx: Tx, beneficiaryId: string): Promise<EnrollmentNoteRow[]> {
  return tx.enrollment_note.findMany({
    where: { softDelete: false, enrollment: { beneficiaryId, softDelete: false } },
    orderBy: { createdAt: 'desc' },
    include: withAuthor,
  });
}

export function create(
  tx: Tx,
  data: { enrollmentId: string; body: string; createdBy?: string | null },
): Promise<EnrollmentNoteRow> {
  return tx.enrollment_note.create({ data, include: withAuthor });
}

export function update(tx: Tx, id: string, body: string): Promise<EnrollmentNoteRow> {
  return tx.enrollment_note.update({ where: { id }, data: { body }, include: withAuthor });
}

export function softDelete(tx: Tx, id: string): Promise<unknown> {
  return tx.enrollment_note.update({ where: { id }, data: { softDelete: true } });
}
