// Portal library service — thin wrapper over portal-library.repository.
// Enforces cross-tenant guards and throws typed errors.
import { NotFoundError } from '@/server/http/errors';
import {
  listLibraryItems,
  listFavorites,
  getLibraryItem,
  toggleFavorite,
  type LibraryItem,
} from '@/server/repositories/portal-library.repository';
import { prisma } from '@/server/prisma';

// ── List items ─────────────────────────────────────────────────────────────

export async function listBeneficiaryLibraryItems(
  beneficiaryId: string,
  opts: { page?: number; limit?: number; type?: string; search?: string } = {},
): Promise<{ items: LibraryItem[]; total: number; page: number; limit: number }> {
  const page = Math.max(1, opts.page ?? 1);
  const limit = Math.min(50, opts.limit ?? 20);
  const { items, total } = await listLibraryItems(prisma, beneficiaryId, {
    ...opts,
    page,
    limit,
  });
  return { items, total, page, limit };
}

// ── List favorites ─────────────────────────────────────────────────────────

export async function listBeneficiaryFavorites(
  beneficiaryId: string,
  opts: { page?: number; limit?: number } = {},
): Promise<{ items: LibraryItem[]; total: number; page: number; limit: number }> {
  const page = Math.max(1, opts.page ?? 1);
  const limit = Math.min(50, opts.limit ?? 20);
  const { items, total } = await listFavorites(prisma, beneficiaryId, { page, limit });
  return { items, total, page, limit };
}

// ── Get single ─────────────────────────────────────────────────────────────

export async function getBeneficiaryLibraryItem(
  itemId: string,
  beneficiaryId: string,
): Promise<LibraryItem> {
  const row = await getLibraryItem(prisma, itemId);
  if (!row) throw new NotFoundError('library_item_not_found');

  // Check if favorited for the context beneficiary.
  const fav = await prisma.portal_library_favorite.findUnique({
    where: { beneficiaryId_libraryItemId: { beneficiaryId, libraryItemId: itemId } },
    select: { id: true },
  });

  return { ...row, isFavorited: !!fav };
}

// ── Toggle favorite ────────────────────────────────────────────────────────

export async function toggleBeneficiaryFavorite(
  beneficiaryId: string,
  itemId: string,
): Promise<{ isFavorited: boolean }> {
  // Guard: item must exist.
  const item = await getLibraryItem(prisma, itemId);
  if (!item) throw new NotFoundError('library_item_not_found');

  return toggleFavorite(prisma, beneficiaryId, itemId);
}
