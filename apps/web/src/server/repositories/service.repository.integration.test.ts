import { it, expect } from 'vitest';
import type { Prisma, PrismaClient } from '@prisma/client';
import { describeIntegration, withRollback } from '@/test/integration';
import * as repo from './service.repository';

// service.code is VarChar(16). Repo params typed PrismaClient → cast the tx.
const asDb = (tx: Prisma.TransactionClient) => tx as unknown as PrismaClient;

describeIntegration('service.repository (integration)', () => {
  it('create → findById/findByCode/checkCodeExists round-trip', async () => {
    await withRollback(async (tx) => {
      const db = asDb(tx);
      const created = await repo.create(db, { code: 'svc-rt', name: 'Intake' });
      expect(created.id).toBeTruthy();
      expect(await repo.findById(db, created.id)).toMatchObject({ code: 'svc-rt', name: 'Intake' });
      expect(await repo.findByCode(db, 'svc-rt')).toMatchObject({ id: created.id });
      expect(await repo.checkCodeExists(db, 'svc-rt')).toBe(true);
      expect(await repo.checkCodeExists(db, 'svc-nope')).toBe(false);
    });
  });

  it('softDelete hides the row and clears status', async () => {
    await withRollback(async (tx) => {
      const db = asDb(tx);
      const created = await repo.create(db, { code: 'svc-del', name: 'X' });
      const deleted = await repo.softDelete(db, created.id);
      expect(deleted.softDelete).toBe(true);
      expect(deleted.status).toBe(false);
      expect(await repo.findById(db, created.id)).toBeNull();
      expect(await repo.findByCode(db, 'svc-del')).toBeNull();
    });
  });

  it('update mutates fields', async () => {
    await withRollback(async (tx) => {
      const db = asDb(tx);
      const created = await repo.create(db, { code: 'svc-upd', name: 'Old' });
      const updated = await repo.update(db, created.id, { name: 'New' });
      expect(updated.name).toBe('New');
    });
  });

  it('list filters soft-deleted + honours search', async () => {
    await withRollback(async (tx) => {
      const db = asDb(tx);
      await repo.create(db, { code: 'svc-aaa', name: 'SvcAlphaUniq' });
      const gone = await repo.create(db, { code: 'svc-bbb', name: 'SvcGoneUniq' });
      await repo.softDelete(db, gone.id);

      const res = await repo.list(db, { limit: 50, search: 'SvcAlphaUniq' });
      expect(res.rows.some((r) => r.name === 'SvcAlphaUniq')).toBe(true);
      expect(res.rows.some((r) => r.id === gone.id)).toBe(false);
      expect(res.total).toBeGreaterThanOrEqual(1);
    });
  });

  it('summary counts active centers + activities for the service', async () => {
    await withRollback(async (tx) => {
      const db = asDb(tx);
      const svc = await repo.create(db, { code: 'svc-sum', name: 'Sum' });
      const center = await tx.center.create({ data: { code: 'ctr-ssum', name: 'C', updatedAt: 0 } as Prisma.centerCreateInput });
      const activity = await tx.activity.create({ data: { code: 'act-ssum', name: 'A', updatedAt: 0 } as Prisma.activityCreateInput });

      await tx.center_service.create({ data: { centerId: center.id, serviceId: svc.id, updatedAt: 0 } });
      await tx.service_activity.create({ data: { serviceId: svc.id, activityId: activity.id, updatedAt: 0 } });
      // soft-deleted activity link excluded.
      const activity2 = await tx.activity.create({ data: { code: 'act-ssum2', name: 'A2', updatedAt: 0 } as Prisma.activityCreateInput });
      await tx.service_activity.create({ data: { serviceId: svc.id, activityId: activity2.id, updatedAt: 0, softDelete: true } });

      expect(await repo.summary(db, svc.id)).toEqual({ centers: 1, activities: 1 });
    });
  });
});
