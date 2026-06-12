/**
 * translation_version repository — Phase 2.
 *
 * Versions are snapshots produced at publish time. The `snapshotData` shape is
 * `{ [lang]: { [keyPath]: value } }` — flat dot-notation so the next-intl
 * runtime route can pick a slice without a server-side rebuild.
 */
import type { Prisma, PrismaClient, VersionSyncStatus } from '@prisma/client';

export type Tx = PrismaClient | Prisma.TransactionClient;

export function list(tx: Tx) {
  return tx.translation_version.findMany({
    orderBy: [{ versionNumber: 'desc' }],
  });
}

export function getById(tx: Tx, id: string) {
  return tx.translation_version.findUnique({ where: { id } });
}

export function getCurrentPublished(tx: Tx) {
  return tx.translation_version.findFirst({
    where: { status: 'PUBLISHED' },
    orderBy: { publishedAt: 'desc' },
  });
}

/**
 * Highest published versionNumber (0 if none). The app reads translations from
 * the DB at request time, so this is the stamp clients compare against to
 * detect "new translations available" (live broadcast or on reconnect) and to
 * invalidate the browser-side catalog cache.
 */
export async function latestPublishedVersionNumber(tx: Tx): Promise<number> {
  const row = await tx.translation_version.findFirst({
    where: { status: 'PUBLISHED' },
    orderBy: { versionNumber: 'desc' },
    select: { versionNumber: true },
  });
  return row?.versionNumber ?? 0;
}

export function create(tx: Tx, data: Prisma.translation_versionUncheckedCreateInput) {
  return tx.translation_version.create({ data });
}

export function updateSyncStatus(
  tx: Tx,
  id: string,
  status: VersionSyncStatus,
  error: string | null = null,
) {
  return tx.translation_version.update({
    where: { id },
    data: { syncStatus: status, syncError: error },
  });
}
