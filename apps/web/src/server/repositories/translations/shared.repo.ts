/**
 * translation_shared_group repository — Phase 2.
 */
import type { Prisma, PrismaClient } from '@prisma/client';

export type Tx = PrismaClient | Prisma.TransactionClient;

export function listGroups(tx: Tx) {
  return tx.translation_shared_group.findMany({
    orderBy: { name: 'asc' },
    include: {
      keys: {
        include: { values: { include: { language: { select: { code: true } } } } },
        orderBy: { keyPath: 'asc' },
      },
    },
  });
}

export function getGroup(tx: Tx, id: string) {
  return tx.translation_shared_group.findUnique({
    where: { id },
    include: {
      keys: {
        include: { values: { include: { language: { select: { code: true } } } } },
      },
    },
  });
}

export function getByName(tx: Tx, name: string) {
  return tx.translation_shared_group.findUnique({ where: { name } });
}

export function createGroup(tx: Tx, data: Prisma.translation_shared_groupUncheckedCreateInput) {
  return tx.translation_shared_group.create({ data });
}

export function updateGroup(
  tx: Tx,
  id: string,
  data: Prisma.translation_shared_groupUncheckedUpdateInput,
) {
  return tx.translation_shared_group.update({ where: { id }, data });
}

export function deleteGroup(tx: Tx, id: string) {
  return tx.translation_shared_group.delete({ where: { id } });
}

/** Move keys into the group and flag them shared. Passing `null` for `groupId`
 *  removes the assignment and clears the shared flag. */
export function assignKeys(tx: Tx, groupId: string | null, keyIds: string[]) {
  if (keyIds.length === 0) return Promise.resolve({ count: 0 });
  return tx.translation_key.updateMany({
    where: { id: { in: keyIds } },
    data: { groupId, isShared: groupId !== null },
  });
}
