/**
 * translation_value repository — Phase 2.
 *
 * All mutations from the editor land here as DRAFT. The publish service then
 * promotes DRAFTs to PUBLISHED in bulk. Status transitions are intentionally
 * not enforced at the repo level — the service is the source of truth for
 * the workflow.
 */
import type { Prisma, PrismaClient } from '@prisma/client';

export type Tx = PrismaClient | Prisma.TransactionClient;

export function getByKeyAndLang(tx: Tx, keyId: string, languageId: string) {
  return tx.translation_value.findUnique({
    where: { keyId_languageId: { keyId, languageId } },
  });
}

export function listByKey(tx: Tx, keyId: string) {
  return tx.translation_value.findMany({
    where: { keyId },
    include: { language: true },
  });
}

/** Upsert a value row keyed by (keyId, languageId). Always writes DRAFT unless
 *  the caller overrides `data.status`. */
export function upsert(
  tx: Tx,
  keyId: string,
  languageId: string,
  data: { value: string; status?: 'DRAFT' | 'PUBLISHED'; isAiGenerated?: boolean; aiConfidence?: number | null; aiModel?: string | null; needsReview?: boolean },
) {
  const create: Prisma.translation_valueUncheckedCreateInput = {
    keyId,
    languageId,
    value: data.value,
    status: data.status ?? 'DRAFT',
    isAiGenerated: data.isAiGenerated ?? false,
    aiConfidence: data.aiConfidence ?? null,
    aiModel: data.aiModel ?? null,
    needsReview: data.needsReview ?? false,
  };
  const update: Prisma.translation_valueUncheckedUpdateInput = {
    value: data.value,
    status: data.status ?? 'DRAFT',
    ...(data.isAiGenerated !== undefined ? { isAiGenerated: data.isAiGenerated } : {}),
    ...(data.aiConfidence !== undefined ? { aiConfidence: data.aiConfidence } : {}),
    ...(data.aiModel !== undefined ? { aiModel: data.aiModel } : {}),
    ...(data.needsReview !== undefined ? { needsReview: data.needsReview } : {}),
  };
  return tx.translation_value.upsert({
    where: { keyId_languageId: { keyId, languageId } },
    create,
    update,
  });
}

/** All DRAFT rows — used to compute the publish diff. */
export function listDraftsForPublish(tx: Tx) {
  return tx.translation_value.findMany({
    where: { status: 'DRAFT' },
    include: { key: true, language: { select: { code: true } } },
  });
}

export function listAllPublished(tx: Tx) {
  return tx.translation_value.findMany({
    where: { status: 'PUBLISHED' },
    include: { key: true, language: { select: { code: true } } },
  });
}

/** Atomic DRAFT→PUBLISHED promotion for every draft row.
 *  Used inside the publish transaction. */
export function promoteAllDraftsToPublished(tx: Tx) {
  return tx.translation_value.updateMany({
    where: { status: 'DRAFT' },
    data: { status: 'PUBLISHED' },
  });
}

export function deleteForKey(tx: Tx, keyId: string) {
  return tx.translation_value.deleteMany({ where: { keyId } });
}

export function countDrafts(tx: Tx) {
  return tx.translation_value.count({ where: { status: 'DRAFT' } });
}

export async function listForKeys(tx: Tx, keyIds: string[]) {
  if (keyIds.length === 0) return [];
  return tx.translation_value.findMany({
    where: { keyId: { in: keyIds } },
    include: { language: { select: { code: true } } },
  });
}
