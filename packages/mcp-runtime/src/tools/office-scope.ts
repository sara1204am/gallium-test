// Office scope helper — composes the WHERE clause every tool uses.
import type { Prisma } from '@prisma/client';

export function officeWhere(officeIds: string[]): Prisma.beneficiaryWhereInput {
  if (officeIds.includes('*')) return {};
  return { officeId: { in: officeIds } };
}
