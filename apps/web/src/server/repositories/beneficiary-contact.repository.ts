import type { Prisma, PrismaClient, beneficiary_contact } from '@prisma/client';
import type { ContactUpsertInput } from '../http/schemas/contact';

type Tx = PrismaClient | Prisma.TransactionClient;

export type ContactRow = beneficiary_contact;

export function listByBeneficiary(tx: Tx, beneficiaryId: string): Promise<ContactRow[]> {
  return tx.beneficiary_contact.findMany({
    where: { beneficiaryId, softDelete: false },
    orderBy: [{ primaryContact: 'desc' }, { lastName: 'asc' }],
  });
}

export function findById(tx: Tx, id: string): Promise<ContactRow | null> {
  return tx.beneficiary_contact.findUnique({ where: { id } });
}

export function create(
  tx: Tx,
  beneficiaryId: string,
  data: ContactUpsertInput,
  createdBy: string | null,
): Promise<ContactRow> {
  return tx.beneficiary_contact.create({ data: { ...data, beneficiaryId, createdBy } });
}

export function update(tx: Tx, id: string, data: Partial<ContactUpsertInput>): Promise<ContactRow> {
  return tx.beneficiary_contact.update({ where: { id }, data });
}

export function softDelete(tx: Tx, id: string): Promise<ContactRow> {
  return tx.beneficiary_contact.update({ where: { id }, data: { softDelete: true } });
}

export function clearOtherPrimaries(tx: Tx, beneficiaryId: string, exceptId: string): Promise<Prisma.BatchPayload> {
  return tx.beneficiary_contact.updateMany({
    where: { beneficiaryId, softDelete: false, primaryContact: true, id: { not: exceptId } },
    data: { primaryContact: false },
  });
}
