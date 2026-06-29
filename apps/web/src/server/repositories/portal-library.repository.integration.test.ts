import { it, expect } from 'vitest';
import { describeIntegration, withRollback } from '@/test/integration';
import type { Prisma, PrismaClient } from '@prisma/client';
import * as repo from './portal-library.repository';

// `pl-…` id prefixes avoid contention with siblings.
type Tx = Prisma.TransactionClient;
const asDb = (tx: Tx) => tx as unknown as PrismaClient;

async function seedBeneficiary(db: PrismaClient, suffix: string) {
  return db.beneficiary.create({
    data: { id: `pl-b-${suffix}`, firstName: 'B', lastName: 'L', email: `pl-${suffix}@portal.io`, softDelete: false, updatedAt: Date.now() },
  });
}

async function seedItem(db: PrismaClient, suffix: string, extra: Record<string, unknown> = {}) {
  return db.portal_library_item.create({
    data: { id: `pl-i-${suffix}`, name: `Item ${suffix}`, type: 'pdf', softDelete: false, updatedAt: 0, ...extra },
  });
}

describeIntegration('portal-library.repository (integration)', () => {
  it('listLibraryItems: live-only, type + search filters, isFavorited flag per beneficiary', async () => {
    await withRollback(async (tx) => {
      const db = asDb(tx);
      const b = await seedBeneficiary(db, 'list');
      const pdf = await seedItem(db, 'pdf', { type: 'pdf', name: 'Annual ReportUniq', description: 'yearly' });
      await seedItem(db, 'link', { type: 'link', name: 'External' });
      await seedItem(db, 'del', { softDelete: true });
      await db.portal_library_favorite.create({ data: { beneficiaryId: b.id, libraryItemId: pdf.id } });

      const { items, total } = await repo.listLibraryItems(db, b.id);
      const ids = items.map((i) => i.id);
      expect(ids).toContain(pdf.id);
      expect(ids).not.toContain('pl-i-del'); // soft-deleted excluded
      expect(total).toBeGreaterThanOrEqual(2);
      expect(items.find((i) => i.id === pdf.id)?.isFavorited).toBe(true);
      expect(items.find((i) => i.id === 'pl-i-link')?.isFavorited).toBe(false);

      expect((await repo.listLibraryItems(db, b.id, { type: 'link' })).items.every((i) => i.type === 'link')).toBe(true);
      const searched = await repo.listLibraryItems(db, b.id, { search: 'ReportUniq' });
      expect(searched.items.map((i) => i.id)).toEqual([pdf.id]);
    });
  });

  it('toggleFavorite flips state and listFavorites reflects it', async () => {
    await withRollback(async (tx) => {
      const db = asDb(tx);
      const b = await seedBeneficiary(db, 'fav');
      const item = await seedItem(db, 'fav');

      expect(await repo.toggleFavorite(db, b.id, item.id)).toEqual({ isFavorited: true });
      expect((await repo.listFavorites(db, b.id)).items.map((i) => i.id)).toEqual([item.id]);

      expect(await repo.toggleFavorite(db, b.id, item.id)).toEqual({ isFavorited: false });
      expect((await repo.listFavorites(db, b.id)).total).toBe(0);
    });
  });

  it('listFavorites excludes soft-deleted items and is beneficiary-scoped', async () => {
    await withRollback(async (tx) => {
      const db = asDb(tx);
      const b = await seedBeneficiary(db, 'favx');
      const other = await seedBeneficiary(db, 'favx-other');
      const live = await seedItem(db, 'favx-live');
      const dead = await seedItem(db, 'favx-dead');
      await db.portal_library_favorite.create({ data: { beneficiaryId: b.id, libraryItemId: live.id } });
      await db.portal_library_favorite.create({ data: { beneficiaryId: b.id, libraryItemId: dead.id } });
      await db.portal_library_favorite.create({ data: { beneficiaryId: other.id, libraryItemId: live.id } });
      await db.portal_library_item.update({ where: { id: dead.id }, data: { softDelete: true } });

      const { items, total } = await repo.listFavorites(db, b.id);
      expect(items.map((i) => i.id)).toEqual([live.id]); // dead item filtered out
      expect(total).toBe(1);
    });
  });

  it('getLibraryItem returns live items, null for soft-deleted', async () => {
    await withRollback(async (tx) => {
      const db = asDb(tx);
      const item = await seedItem(db, 'get');
      expect((await repo.getLibraryItem(db, item.id))?.id).toBe(item.id);
      await db.portal_library_item.update({ where: { id: item.id }, data: { softDelete: true } });
      expect(await repo.getLibraryItem(db, item.id)).toBeNull();
    });
  });
});
