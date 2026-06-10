// Portal library repository — pure functions over portal_library_item and
// portal_library_favorite. Every query gates on beneficiaryId / softDelete to
// prevent cross-tenant leakage.
import type { Prisma, PrismaClient } from '@prisma/client';

type Db = PrismaClient | Prisma.TransactionClient;

// ── Selects ────────────────────────────────────────────────────────────────

const ITEM_SELECT = {
  id: true,
  name: true,
  type: true,
  categoryCt: true,
  description: true,
  url: true,
  dmsId: true,
  visibility: true,
  publishedAt: true,
  createdAt: true,
} as const;

export type LibraryItem = Prisma.portal_library_itemGetPayload<{
  select: typeof ITEM_SELECT;
}> & { isFavorited: boolean };

// ── Queries ────────────────────────────────────────────────────────────────

export async function listLibraryItems(
  db: Db,
  beneficiaryId: string,
  opts: {
    page?: number;
    limit?: number;
    type?: string;
    search?: string;
  } = {},
): Promise<{ items: LibraryItem[]; total: number }> {
  const page = Math.max(1, opts.page ?? 1);
  const limit = Math.min(100, opts.limit ?? 20);
  const skip = (page - 1) * limit;

  const where: Prisma.portal_library_itemWhereInput = {
    softDelete: false,
    ...(opts.type ? { type: opts.type } : {}),
    ...(opts.search
      ? {
          OR: [
            { name: { contains: opts.search, mode: 'insensitive' } },
            { description: { contains: opts.search, mode: 'insensitive' } },
          ],
        }
      : {}),
  };

  const [rows, total, favSet] = await Promise.all([
    (db as PrismaClient).portal_library_item.findMany({
      where,
      select: ITEM_SELECT,
      orderBy: { createdAt: 'desc' },
      skip,
      take: limit,
    }),
    (db as PrismaClient).portal_library_item.count({ where }),
    (db as PrismaClient).portal_library_favorite.findMany({
      where: { beneficiaryId },
      select: { libraryItemId: true },
    }),
  ]);

  const favIds = new Set(favSet.map((f) => f.libraryItemId));
  const items: LibraryItem[] = rows.map((row) => ({
    ...row,
    isFavorited: favIds.has(row.id),
  }));

  return { items, total };
}

export async function listFavorites(
  db: Db,
  beneficiaryId: string,
  opts: { page?: number; limit?: number } = {},
): Promise<{ items: LibraryItem[]; total: number }> {
  const page = Math.max(1, opts.page ?? 1);
  const limit = Math.min(100, opts.limit ?? 20);
  const skip = (page - 1) * limit;

  const where: Prisma.portal_library_favoriteWhereInput = {
    beneficiaryId,
    libraryItem: { softDelete: false },
  };

  const [favRows, total] = await Promise.all([
    (db as PrismaClient).portal_library_favorite.findMany({
      where,
      select: {
        libraryItemId: true,
        libraryItem: { select: ITEM_SELECT },
      },
      orderBy: { createdAt: 'desc' },
      skip,
      take: limit,
    }),
    (db as PrismaClient).portal_library_favorite.count({ where }),
  ]);

  const items: LibraryItem[] = favRows.map((f) => ({
    ...f.libraryItem,
    isFavorited: true,
  }));

  return { items, total };
}

export async function getLibraryItem(
  db: Db,
  itemId: string,
): Promise<Prisma.portal_library_itemGetPayload<{ select: typeof ITEM_SELECT }> | null> {
  return (db as PrismaClient).portal_library_item.findFirst({
    where: { id: itemId, softDelete: false },
    select: ITEM_SELECT,
  });
}

// ── Mutations ──────────────────────────────────────────────────────────────

/**
 * Toggle favorite: creates if absent, deletes if present.
 * Returns the new state.
 */
export async function toggleFavorite(
  db: Db,
  beneficiaryId: string,
  itemId: string,
): Promise<{ isFavorited: boolean }> {
  const existing = await (db as PrismaClient).portal_library_favorite.findUnique({
    where: { beneficiaryId_libraryItemId: { beneficiaryId, libraryItemId: itemId } },
    select: { id: true },
  });

  if (existing) {
    await (db as PrismaClient).portal_library_favorite.delete({
      where: { beneficiaryId_libraryItemId: { beneficiaryId, libraryItemId: itemId } },
    });
    return { isFavorited: false };
  }

  await (db as PrismaClient).portal_library_favorite.create({
    data: {
      beneficiaryId,
      libraryItemId: itemId,
    },
  });
  return { isFavorited: true };
}
