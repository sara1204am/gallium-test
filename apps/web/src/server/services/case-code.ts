import type { Prisma, PrismaClient } from '@prisma/client';

type Tx = PrismaClient | Prisma.TransactionClient;

/** FOC-<officeCode>-<seq4> (zero-padded to at least 4 digits). */
export function formatCaseCode(officeCode: string, seq: number): string {
  return `FOC-${officeCode}-${String(seq).padStart(4, '0')}`;
}

/**
 * Allocate the next caseCode for a beneficiary's office. Runs inside the
 * caller's transaction; sequence = count of existing codes in that office + 1.
 * Returns null when the beneficiary has no office (caseCode stays null).
 *
 * Race-condition guard: acquire a Postgres advisory transaction lock keyed by
 * officeId before counting. This serializes concurrent allocations for the same
 * office within the same READ COMMITTED transaction batch, preventing two
 * simultaneous creates from computing the same sequence number and then
 * colliding on the @unique constraint.
 */
export async function allocateCaseCode(tx: Tx, officeId: string | null): Promise<string | null> {
  if (!officeId) return null;
  const office = await tx.office.findUnique({ where: { id: officeId }, select: { code: true } });
  if (!office) return null;

  // Serialize per-office allocations: the lock is released automatically when
  // the surrounding transaction commits or rolls back.
  await (tx as Prisma.TransactionClient).$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${'casecode:' + officeId}))`;

  const used = await tx.beneficiary.count({ where: { officeId, caseCode: { not: null } } });
  return formatCaseCode(office.code, used + 1);
}
