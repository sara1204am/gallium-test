import { Prisma, type PrismaClient } from '@prisma/client';

type Tx = PrismaClient | Prisma.TransactionClient;

/** FOC-<officeCode>-<seq4> (zero-padded to at least 4 digits). */
export function formatCaseCode(officeCode: string, seq: number): string {
  return `FOC-${officeCode}-${String(seq).padStart(4, '0')}`;
}

/**
 * Allocate the next caseCode for a beneficiary's office. Runs inside the
 * caller's transaction; sequence = count of existing codes in that office + 1.
 * Returns null when the beneficiary has no office (caseCode stays null).
 */
export async function allocateCaseCode(tx: Tx, officeId: string | null): Promise<string | null> {
  if (!officeId) return null;
  const office = await tx.office.findUnique({ where: { id: officeId }, select: { code: true } });
  if (!office) return null;
  const used = await tx.beneficiary.count({ where: { officeId, caseCode: { not: null } } });
  return formatCaseCode(office.code, used + 1);
}
