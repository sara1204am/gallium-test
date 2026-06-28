import { describe, it, expect } from 'vitest';
import type { PrismaClient, Prisma } from '@prisma/client';
import { describeIntegration, withRollback } from '@/test/integration';
import * as repo from './office.repository';

// Repo fns are typed `PrismaClient`; the harness gives a TransactionClient. They
// are runtime-compatible (same query methods), so cast once per test. Rollback
// isolates each test → short static `off-*` codes (VarChar(50)) never collide.
const asDb = (tx: Prisma.TransactionClient) => tx as unknown as PrismaClient;

describeIntegration('office.repository (integration)', () => {
  it('create → findOfficeById/checkCodeExists round-trip', async () => {
    await withRollback(async (tx) => {
      const db = asDb(tx);
      const created = await repo.createOffice(db, {
        name: 'OffRoundtrip',
        code: 'off-rt',
        typeId: 'CLINIC',
        cityCt: 'cit-rt',
      });
      expect(created.id).toBeTruthy();
      expect(created.status).toBe(true);
      expect(created.softDelete).toBe(false);

      expect(await repo.findOfficeById(db, created.id)).toMatchObject({
        code: 'off-rt',
        name: 'OffRoundtrip',
        typeId: 'CLINIC',
      });
      expect(await repo.checkCodeExists(db, 'off-rt')).toBe(true);
      expect(await repo.checkCodeExists(db, 'off-missing')).toBe(false);
      // excludeId: the row itself must not count as a clash.
      expect(await repo.checkCodeExists(db, 'off-rt', created.id)).toBe(false);
    });
  });

  it('update mutates fields incl. nullable address + hours JSON', async () => {
    await withRollback(async (tx) => {
      const db = asDb(tx);
      const created = await repo.createOffice(db, { code: 'off-upd', name: 'Before' });
      const updated = await repo.updateOffice(db, created.id, {
        name: 'After',
        addressStreet: 'Main St 1',
        hours: { mon: '9-5' },
        status: false,
      });
      expect(updated).toMatchObject({ name: 'After', addressStreet: 'Main St 1', status: false });
      expect(updated.hours).toEqual({ mon: '9-5' });
    });
  });

  it('softDelete hides from findOfficeById but restore + includingDeleted resurface', async () => {
    await withRollback(async (tx) => {
      const db = asDb(tx);
      const created = await repo.createOffice(db, { code: 'off-del', name: 'Trash' });
      await repo.softDeleteOffice(db, created.id);

      expect(await repo.findOfficeById(db, created.id)).toBeNull();
      expect(await repo.findOfficeByIdIncludingDeleted(db, created.id)).toMatchObject({
        id: created.id,
        softDelete: true,
      });
      const trashed = await repo.findTrashedOffices(db);
      expect(trashed.some((o) => o.id === created.id)).toBe(true);

      const restored = await repo.restoreOffice(db, created.id);
      expect(restored.softDelete).toBe(false);
      expect(restored.status).toBe(true);
      expect(await repo.findOfficeById(db, created.id)).not.toBeNull();
    });
  });

  it('findAllOffices excludes soft-deleted and honours officeIds scope', async () => {
    await withRollback(async (tx) => {
      const db = asDb(tx);
      const a = await repo.createOffice(db, { code: 'off-all-a', name: 'AllA' });
      const b = await repo.createOffice(db, { code: 'off-all-b', name: 'AllB' });
      const gone = await repo.createOffice(db, { code: 'off-all-x', name: 'AllX' });
      await repo.softDeleteOffice(db, gone.id);

      const all = await repo.findAllOffices(db);
      expect(all.some((o) => o.id === a.id)).toBe(true);
      expect(all.some((o) => o.id === gone.id)).toBe(false);

      const scoped = await repo.findAllOffices(db, { officeIds: [a.id] });
      expect(scoped.map((o) => o.id)).toContain(a.id);
      expect(scoped.some((o) => o.id === b.id)).toBe(false);
    });
  });

  it('listOffices: search filter, office scope, pagination cursor', async () => {
    await withRollback(async (tx) => {
      const db = asDb(tx);
      // Names chosen so name-asc order is deterministic: Zeta1 < Zeta2 < Zeta3.
      const o1 = await repo.createOffice(db, { code: 'off-z1', name: 'ZetaListUniq1' });
      const o2 = await repo.createOffice(db, { code: 'off-z2', name: 'ZetaListUniq2' });
      const o3 = await repo.createOffice(db, { code: 'off-z3', name: 'ZetaListUniq3' });

      const found = await repo.listOffices(db, { search: 'ZetaListUniq' });
      expect(found.total).toBeGreaterThanOrEqual(3);
      expect(found.rows.length).toBeGreaterThanOrEqual(3);

      // Scope to our three ids + tiny limit to force a cursor.
      const ids = [o1.id, o2.id, o3.id];
      const page1 = await repo.listOffices(db, { officeIds: ids, limit: 2 });
      expect(page1.total).toBe(3);
      expect(page1.rows).toHaveLength(2);
      expect(page1.nextCursor).toBeTruthy();

      const page2 = await repo.listOffices(db, {
        officeIds: ids,
        limit: 2,
        cursor: page1.nextCursor,
      });
      expect(page2.rows).toHaveLength(1);
      expect(page2.nextCursor).toBeUndefined();

      // No overlap between pages, all three returned across both.
      const seen = [...page1.rows, ...page2.rows].map((r) => r.id);
      expect(new Set(seen).size).toBe(3);
    });
  });

  it('getAncestorIds / getOfficeIdsWithDescendants walk the raw-SQL recursive tree', async () => {
    await withRollback(async (tx) => {
      const db = asDb(tx);
      const root = await repo.createOffice(db, { code: 'off-root', name: 'Root' });
      const mid = await repo.createOffice(db, {
        code: 'off-mid',
        name: 'Mid',
        officeDependencyId: root.id,
      });
      const leaf = await repo.createOffice(db, {
        code: 'off-leaf',
        name: 'Leaf',
        officeDependencyId: mid.id,
      });

      const ancestors = await repo.getAncestorIds(db, leaf.id);
      expect(ancestors).toEqual(expect.arrayContaining([mid.id, root.id]));
      expect(ancestors).not.toContain(leaf.id); // self excluded

      const descendants = await repo.getOfficeIdsWithDescendants(db, [root.id]);
      expect(descendants).toEqual(expect.arrayContaining([root.id, mid.id, leaf.id]));

      // Fail-closed: empty roots → empty result, no query run.
      expect(await repo.getOfficeIdsWithDescendants(db, [])).toEqual([]);
    });
  });
});
