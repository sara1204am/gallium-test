import { describe, it, expect } from 'vitest';
import type { PrismaClient, Prisma } from '@prisma/client';
import { describeIntegration, withRollback } from '@/test/integration';
import * as repo from './catalog.repository';

// Repo fns are typed `PrismaClient`; the harness gives a TransactionClient.
// Runtime-compatible, so cast once per test. Rollback isolates each test →
// short static `cat-*` codes (VarChar(100)) never collide across runs.
const asDb = (tx: Prisma.TransactionClient) => tx as unknown as PrismaClient;

describeIntegration('catalog.repository (integration)', () => {
  it('createCatalog → findById/findByCode/checkCode round-trip', async () => {
    await withRollback(async (tx) => {
      const db = asDb(tx);
      const created = await repo.createCatalog(db, {
        code: 'cat-rt',
        name: 'Countries',
        nameTranslations: { en: 'Countries', es: 'Paises' },
        sortOrder: 5,
      });
      expect(created.id).toBeTruthy();
      expect(created._count.items).toBe(0);

      expect(await repo.findCatalogById(db, created.id)).toMatchObject({
        code: 'cat-rt',
        name: 'Countries',
        sortOrder: 5,
      });
      expect(await repo.findCatalogByCode(db, 'cat-rt')).toMatchObject({ id: created.id });
      expect(await repo.checkCatalogCodeExists(db, 'cat-rt')).toBe(true);
      expect(await repo.checkCatalogCodeExists(db, 'cat-missing')).toBe(false);
      expect(await repo.checkCatalogCodeExists(db, 'cat-rt', created.id)).toBe(false);
    });
  });

  it('updateCatalog mutates name/sortOrder/icon and softDeleteCatalog hides it', async () => {
    await withRollback(async (tx) => {
      const db = asDb(tx);
      const created = await repo.createCatalog(db, { code: 'cat-upd', name: 'Before' });
      const updated = await repo.updateCatalog(db, created.id, {
        name: 'After',
        sortOrder: 9,
        icon: 'globe',
      });
      expect(updated).toMatchObject({ name: 'After', sortOrder: 9, icon: 'globe' });

      await repo.softDeleteCatalog(db, created.id);
      expect(await repo.findCatalogById(db, created.id)).toBeNull();
      expect(await repo.findCatalogByCode(db, 'cat-upd')).toBeNull();
    });
  });

  it('findAllCatalogs excludes soft-deleted, ordered by sortOrder', async () => {
    await withRollback(async (tx) => {
      const db = asDb(tx);
      const keep = await repo.createCatalog(db, { code: 'cat-keep', name: 'KeepUniq' });
      const gone = await repo.createCatalog(db, { code: 'cat-gone', name: 'GoneUniq' });
      await repo.softDeleteCatalog(db, gone.id);

      const all = await repo.findAllCatalogs(db);
      expect(all.some((c) => c.id === keep.id)).toBe(true);
      expect(all.some((c) => c.id === gone.id)).toBe(false);
    });
  });

  it('catalog dependency add/remove surfaces in dependsOn', async () => {
    await withRollback(async (tx) => {
      const db = asDb(tx);
      const parent = await repo.createCatalog(db, { code: 'cat-dep-parent', name: 'Country' });
      const child = await repo.createCatalog(db, { code: 'cat-dep-child', name: 'City' });

      await repo.addCatalogDependency(db, child.id, parent.id);
      // upsert path: re-adding is idempotent.
      await repo.addCatalogDependency(db, child.id, parent.id);

      const fetched = await repo.findCatalogById(db, child.id);
      expect(fetched?.dependsOn.map((d) => d.parent.id)).toContain(parent.id);

      await repo.removeCatalogDependency(db, child.id, parent.id);
      const after = await repo.findCatalogById(db, child.id);
      expect(after?.dependsOn).toHaveLength(0);
    });
  });

  // NOTE: reorderCatalogTree is intentionally NOT covered here — it calls
  // `prisma.$transaction([...])` (a batch transaction), which a
  // TransactionClient does not expose, so it cannot run inside `withRollback`.

  // ── Items ──
  it('createItem → findItemsByCatalog/findItemById with active + parent filters', async () => {
    await withRollback(async (tx) => {
      const db = asDb(tx);
      const cat = await repo.createCatalog(db, { code: 'cat-items', name: 'Items' });

      const root = await repo.createItem(db, {
        catalogId: cat.id,
        code: 'es',
        label: 'Spain',
        sortOrder: 0,
      });
      const childItem = await repo.createItem(db, {
        catalogId: cat.id,
        code: 'es-mad',
        label: 'Madrid',
        parentItemId: root.id,
        sortOrder: 1,
      });
      const inactive = await repo.createItem(db, { catalogId: cat.id, code: 'es-off', label: 'Off' });
      await repo.updateItem(db, inactive.id, { active: false });

      expect(await repo.findItemById(db, root.id)).toMatchObject({ code: 'es', label: 'Spain' });
      expect(await repo.checkItemCodeExists(db, cat.id, 'es')).toBe(true);
      expect(await repo.checkItemCodeExists(db, cat.id, 'es', root.id)).toBe(false);
      expect(await repo.checkItemCodeExists(db, cat.id, 'nope')).toBe(false);

      // activeOnly excludes the deactivated item.
      const activeItems = await repo.findItemsByCatalog(db, cat.id, { activeOnly: true });
      expect(activeItems.some((i) => i.id === inactive.id)).toBe(false);
      expect(activeItems.some((i) => i.id === root.id)).toBe(true);

      // parentItemId filter: only Madrid (child of root).
      const kids = await repo.findItemsByCatalog(db, cat.id, { parentItemId: root.id });
      expect(kids.map((i) => i.id)).toEqual([childItem.id]);

      // top-level (parentItemId: null) excludes the child.
      const tops = await repo.findItemsByCatalog(db, cat.id, { parentItemId: null });
      expect(tops.some((i) => i.id === childItem.id)).toBe(false);
      expect(tops.some((i) => i.id === root.id)).toBe(true);
    });
  });

  it('softDeleteItem hides item from list/find', async () => {
    await withRollback(async (tx) => {
      const db = asDb(tx);
      const cat = await repo.createCatalog(db, { code: 'cat-del-item', name: 'C' });
      const item = await repo.createItem(db, { catalogId: cat.id, code: 'x', label: 'X' });

      await repo.softDeleteItem(db, item.id);
      expect(await repo.findItemById(db, item.id)).toBeNull();
      const items = await repo.findItemsByCatalog(db, cat.id);
      expect(items.some((i) => i.id === item.id)).toBe(false);
    });
  });

  it('findCatalogOverlap reports catalogs sharing item codes', async () => {
    await withRollback(async (tx) => {
      const db = asDb(tx);
      const me = await repo.createCatalog(db, { code: 'cat-ovl-me', name: 'Me' });
      const other = await repo.createCatalog(db, { code: 'cat-ovl-other', name: 'Other' });

      // 2 shared codes → passes the count >= 2 threshold.
      for (const code of ['ovl1', 'ovl2', 'ovl3']) {
        await repo.createItem(db, { catalogId: me.id, code, label: code });
      }
      await repo.createItem(db, { catalogId: other.id, code: 'ovl1', label: 'a' });
      await repo.createItem(db, { catalogId: other.id, code: 'ovl2', label: 'b' });

      const overlap = await repo.findCatalogOverlap(db, me.id);
      const hit = overlap.find((o) => o.catalogId === other.id);
      expect(hit).toBeTruthy();
      expect(hit?.count).toBe(2);
      expect(hit?.sharedCodes).toEqual(expect.arrayContaining(['ovl1', 'ovl2']));

      // Empty catalog → no overlap.
      const empty = await repo.createCatalog(db, { code: 'cat-ovl-empty', name: 'E' });
      expect(await repo.findCatalogOverlap(db, empty.id)).toEqual([]);
    });
  });
});
