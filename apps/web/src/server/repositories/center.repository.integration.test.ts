import { it, expect } from 'vitest';
import type { Prisma, PrismaClient } from '@prisma/client';
import { describeIntegration, withRollback } from '@/test/integration';
import * as repo from './center.repository';

// center.code is VarChar(16); rollback isolates each test so short static codes
// are safe. Repo params are typed PrismaClient; the rollback tx satisfies the
// subset used, so we cast.
const asDb = (tx: Prisma.TransactionClient) => tx as unknown as PrismaClient;

describeIntegration('center.repository (integration)', () => {
  it('create → findById/findByCode/checkCodeExists round-trip', async () => {
    await withRollback(async (tx) => {
      const db = asDb(tx);
      const created = await repo.create(db, { code: 'ctr-rt', name: 'Main Center' });
      expect(created.id).toBeTruthy();
      expect(await repo.findById(db, created.id)).toMatchObject({ code: 'ctr-rt', name: 'Main Center' });
      expect(await repo.findByCode(db, 'ctr-rt')).toMatchObject({ id: created.id });
      expect(await repo.checkCodeExists(db, 'ctr-rt')).toBe(true);
      expect(await repo.checkCodeExists(db, 'ctr-nope')).toBe(false);
    });
  });

  it('softDelete hides the row and clears status', async () => {
    await withRollback(async (tx) => {
      const db = asDb(tx);
      const created = await repo.create(db, { code: 'ctr-del', name: 'X' });
      const deleted = await repo.softDelete(db, created.id);
      expect(deleted.softDelete).toBe(true);
      expect(deleted.status).toBe(false);
      expect(await repo.findById(db, created.id)).toBeNull();
      expect(await repo.findByCode(db, 'ctr-del')).toBeNull();
      // checkCodeExists ignores soft-delete (unique-constraint guard).
      expect(await repo.checkCodeExists(db, 'ctr-del')).toBe(true);
    });
  });

  it('update mutates fields', async () => {
    await withRollback(async (tx) => {
      const db = asDb(tx);
      const created = await repo.create(db, { code: 'ctr-upd', name: 'Old' });
      const updated = await repo.update(db, created.id, { name: 'New' });
      expect(updated.name).toBe('New');
    });
  });

  it('list filters soft-deleted, honours search + paginates via nextCursor', async () => {
    await withRollback(async (tx) => {
      const db = asDb(tx);
      await repo.create(db, { code: 'ctr-aaa', name: 'CtrAlphaUniq' });
      await repo.create(db, { code: 'ctr-bbb', name: 'CtrBetaUniq' });
      const gone = await repo.create(db, { code: 'ctr-ccc', name: 'CtrGoneUniq' });
      await repo.softDelete(db, gone.id);

      const all = await repo.list(db, { limit: 50, search: 'CtrAlphaUniq' });
      expect(all.rows.some((r) => r.name === 'CtrAlphaUniq')).toBe(true);
      expect(all.rows.some((r) => r.id === gone.id)).toBe(false);

      const page = await repo.list(db, { limit: 1, search: 'Ctr' });
      // search 'Ctr' may match other rows in the shared DB; just assert paging shape.
      expect(page.rows).toHaveLength(1);
      expect(page.total).toBeGreaterThanOrEqual(2);
      if (page.nextCursor) {
        const next = await repo.list(db, { limit: 1, search: 'Ctr', cursor: page.nextCursor });
        expect(next.rows[0]?.id).not.toBe(page.rows[0]!.id);
      }
    });
  });

  it('summary counts active services + offices for the center', async () => {
    await withRollback(async (tx) => {
      const db = asDb(tx);
      const center = await repo.create(db, { code: 'ctr-sum', name: 'Sum' });
      const office = await tx.office.create({ data: { code: `off-ctrsum-${Date.now()}` } });
      const svc = await tx.service.create({ data: { code: 'svc-csum', name: 'Svc', updatedAt: 0 } as Prisma.serviceCreateInput });

      await tx.center_service.create({ data: { centerId: center.id, serviceId: svc.id, updatedAt: 0 } });
      await tx.office_center.create({ data: { centerId: center.id, officeId: office.id, updatedAt: 0 } });
      // soft-deleted link must not count.
      const svc2 = await tx.service.create({ data: { code: 'svc-csum2', name: 'Svc2', updatedAt: 0 } as Prisma.serviceCreateInput });
      await tx.center_service.create({ data: { centerId: center.id, serviceId: svc2.id, updatedAt: 0, softDelete: true } });

      expect(await repo.summary(db, center.id)).toEqual({ services: 1, offices: 1 });
    });
  });
});
