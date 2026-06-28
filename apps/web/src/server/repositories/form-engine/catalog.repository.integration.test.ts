import { describe, it, expect } from 'vitest';
import { describeIntegration, withRollback } from '@/test/integration';
import type { Prisma, PrismaClient } from '@prisma/client';
import * as repo from './catalog.repository';

const asDb = (tx: Prisma.TransactionClient) => tx as unknown as PrismaClient;
const nowEpoch = () => Date.now();

async function seedProject(tx: Prisma.TransactionClient, id: string) {
  await tx.fe_project.create({
    data: { id, name: 'P', code: id, defaultLanguage: 'en', updatedAt: nowEpoch() },
  });
  return id;
}

async function seedComponent(tx: Prisma.TransactionClient, id: string, projectId: string) {
  await tx.fe_component.create({
    data: { id, projectId, name: 'Cmp', updatedAt: nowEpoch() },
  });
  return id;
}

describeIntegration('catalog.repository (integration)', () => {
  it('create mints catalog uid + stamps option uids → findById/byUid round-trip', async () => {
    await withRollback(async (tx) => {
      const db = asDb(tx);
      const projectId = await seedProject(tx, 'fe-cat-proj-rt');
      const cmp = await seedComponent(tx, 'fe-cat-cmp-rt', projectId);

      const cat = await repo.createCatalog(db, {
        projectId,
        name: 'Countries',
        description: 'd',
        componentId: cmp,
        aliases: ['country_list'],
        title: '  Title  ',
        note: null,
        options: [{ value: 'es', label: { en: 'Spain' } }, { value: 'fr', label: { en: 'France' } }],
      });

      expect(cat.uid).toMatch(/^[0-9a-f]{8}$/);
      expect(cat.title).toBe('Title'); // trimmed
      expect(cat.note).toBeNull();
      expect(cat.aliases).toEqual(['country_list']);
      expect(cat.editable).toBe(true);
      // every option got a stamped uid
      for (const opt of cat.options) {
        expect(opt.uid).toMatch(/^[0-9a-f]{8}$/);
      }

      const byId = await repo.findCatalogById(db, projectId, cat.id);
      expect(byId).toMatchObject({ id: cat.id, name: 'Countries', componentId: cmp });

      const byUid = await repo.findCatalogByUid(db, cat.uid!);
      expect(byUid).toMatchObject({ id: cat.id });

      // wrong-project scope
      expect(await repo.findCatalogById(db, 'other', cat.id)).toBeNull();
    });
  });

  it('list by project + component filter, ordered, soft-deleted excluded', async () => {
    await withRollback(async (tx) => {
      const db = asDb(tx);
      const projectId = await seedProject(tx, 'fe-cat-proj-list');
      const cmp = await seedComponent(tx, 'fe-cat-cmp-list', projectId);

      const a = await repo.createCatalog(db, { projectId, name: 'A', componentId: cmp });
      const b = await repo.createCatalog(db, { projectId, name: 'B' });

      const all = await repo.findAllCatalogsByProject(db, projectId);
      expect(all.map((c) => c.id)).toEqual(expect.arrayContaining([a.id, b.id]));

      const byCmp = await repo.findCatalogsByProject(db, projectId, cmp);
      expect(byCmp.map((c) => c.id)).toEqual([a.id]);

      await repo.deleteCatalog(db, projectId, a.id);
      const afterDelete = await repo.findAllCatalogsByProject(db, projectId);
      expect(afterDelete.map((c) => c.id)).not.toContain(a.id);
      expect(afterDelete.map((c) => c.id)).toContain(b.id);
      expect(await repo.findCatalogById(db, projectId, a.id)).toBeNull();
    });
  });

  it('update writes only present keys; title/note clear via explicit null', async () => {
    await withRollback(async (tx) => {
      const db = asDb(tx);
      const projectId = await seedProject(tx, 'fe-cat-proj-up');
      const cat = await repo.createCatalog(db, {
        projectId,
        name: 'Old',
        title: 'T',
        note: 'N',
        options: [{ value: 'x', label: { en: 'X' } }],
      });

      const updated = await repo.updateCatalog(db, cat.id, {
        name: 'New',
        editable: false,
        aliases: ['alias1'],
        title: null, // explicit clear
        options: [{ value: 'y', label: { en: 'Y' } }, { value: 'z', label: { en: 'Z' } }],
      });

      expect(updated).toMatchObject({ name: 'New', editable: false, aliases: ['alias1'], title: null });
      expect(updated.note).toBe('N'); // not present in update → untouched
      // new options re-stamped with uids
      expect(updated.options.map((o) => o.value)).toEqual(['y', 'z']);
      for (const o of updated.options) expect(o.uid).toMatch(/^[0-9a-f]{8}$/);
    });
  });

  it('delete unlinks catalogRef/catalogCode from workbench form schema', async () => {
    await withRollback(async (tx) => {
      const db = asDb(tx);
      const projectId = await seedProject(tx, 'fe-cat-proj-del');
      const cat = await repo.createCatalog(db, { projectId, name: 'Linked' });

      // a form that references the catalog by both id and synthetic code
      await tx.fe_workbench_form.create({
        data: {
          id: 'fe-cat-form-del',
          projectId,
          formId: 'f',
          updatedAt: nowEpoch(),
          schema: [
            { type: 'select', key: 'a', catalogRef: cat.id },
            { type: 'select', key: 'b', catalogCode: `fe-${cat.uid}` },
            { type: 'text', key: 'c' },
          ] as Prisma.InputJsonValue,
        },
      });

      await repo.deleteCatalog(db, projectId, cat.id);

      const form = await tx.fe_workbench_form.findUnique({ where: { id: 'fe-cat-form-del' } });
      const schema = form!.schema as Array<Record<string, unknown>>;
      expect(schema[0]!.catalogRef).toBeUndefined();
      expect(schema[1]!.catalogCode).toBeUndefined();
      expect(schema[2]!.key).toBe('c'); // untouched field survives
    });
  });

  it('dedup + promote stubs are no-ops', async () => {
    await withRollback(async (tx) => {
      const db = asDb(tx);
      expect(await repo.dedupCatalogsByValue(db, 'any')).toEqual({ merged: 0, removed: 0 });
      expect(await repo.promoteInlineLists(db, 'any')).toEqual({ promoted: 0 });
    });
  });
});
