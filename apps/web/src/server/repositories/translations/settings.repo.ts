/**
 * translation_module_settings repository — Phase 2.
 *
 * Single row keyed by `id = "singleton"`. The migration inserted the row
 * already (Phase 1) — we never create from this repo.
 */
import type { Prisma, PrismaClient } from '@prisma/client';

export type Tx = PrismaClient | Prisma.TransactionClient;

const SINGLETON_ID = 'singleton';

export function get(tx: Tx) {
  return tx.translation_module_settings.findUnique({ where: { id: SINGLETON_ID } });
}

export function update(
  tx: Tx,
  data: Prisma.translation_module_settingsUncheckedUpdateInput,
) {
  return tx.translation_module_settings.update({ where: { id: SINGLETON_ID }, data });
}
