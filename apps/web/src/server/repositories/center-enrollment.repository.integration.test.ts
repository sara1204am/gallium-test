import { it, expect } from 'vitest';
import type { Prisma, PrismaClient } from '@prisma/client';
import { describeIntegration, withRollback } from '@/test/integration';
import * as repo from './center-enrollment.repository';

// center_enrollment FK parents: beneficiary + center. Repo params typed
// PrismaClient → cast the rollback tx. center.code VarChar(16), service code(16).
const asDb = (tx: Prisma.TransactionClient) => tx as unknown as PrismaClient;
const now = () => Date.now();

async function seedBeneficiary(tx: Prisma.TransactionClient) {
  return tx.beneficiary.create({ data: { firstName: 'Enr', lastName: 'Benef', updatedAt: now() } });
}
async function seedCenter(tx: Prisma.TransactionClient, code: string) {
  return tx.center.create({ data: { code, name: `Center ${code}`, updatedAt: 0 } as Prisma.centerCreateInput });
}

describeIntegration('center-enrollment.repository (integration)', () => {
  it('create → findById maps center info + (empty) services', async () => {
    await withRollback(async (tx) => {
      const db = asDb(tx);
      const benef = await seedBeneficiary(tx);
      const center = await seedCenter(tx, 'cen-rt');

      const created = await repo.create(db, { beneficiaryId: benef.id, centerId: center.id });
      expect(created.status).toBe('open');

      const row = await repo.findById(db, created.id);
      expect(row).not.toBeNull();
      expect(row!.center).toMatchObject({ id: center.id, code: 'cen-rt' });
      expect(row!.services).toEqual([]);
    });
  });

  it('findById includes active center services (ordered, filtered)', async () => {
    await withRollback(async (tx) => {
      const db = asDb(tx);
      const benef = await seedBeneficiary(tx);
      const center = await seedCenter(tx, 'cen-svc');
      const svcB = await tx.service.create({ data: { code: 'svc-cb', name: 'B', updatedAt: 0 } as Prisma.serviceCreateInput });
      const svcA = await tx.service.create({ data: { code: 'svc-ca', name: 'A', updatedAt: 0 } as Prisma.serviceCreateInput });
      const svcGone = await tx.service.create({ data: { code: 'svc-cg', name: 'G', updatedAt: 0 } as Prisma.serviceCreateInput });
      // sortOrder: A(1) before B(2); soft-deleted link excluded.
      await tx.center_service.create({ data: { centerId: center.id, serviceId: svcA.id, sortOrder: 1, updatedAt: 0 } });
      await tx.center_service.create({ data: { centerId: center.id, serviceId: svcB.id, sortOrder: 2, updatedAt: 0 } });
      await tx.center_service.create({ data: { centerId: center.id, serviceId: svcGone.id, sortOrder: 3, updatedAt: 0, softDelete: true } });

      const enr = await repo.create(db, { beneficiaryId: benef.id, centerId: center.id });
      const row = await repo.findById(db, enr.id);
      expect(row!.services.map((s) => s.id)).toEqual([svcA.id, svcB.id]);
    });
  });

  it('findOpen / countActive / listByBeneficiary respect status + soft-delete', async () => {
    await withRollback(async (tx) => {
      const db = asDb(tx);
      const benef = await seedBeneficiary(tx);
      const c1 = await seedCenter(tx, 'cen-o1');
      const c2 = await seedCenter(tx, 'cen-o2');

      const open = await repo.create(db, { beneficiaryId: benef.id, centerId: c1.id });
      const closed = await repo.create(db, { beneficiaryId: benef.id, centerId: c2.id, status: 'closed' });

      expect(await repo.findOpen(db, benef.id, c1.id)).toMatchObject({ id: open.id });
      expect(await repo.findOpen(db, benef.id, c2.id)).toBeNull(); // closed
      expect(await repo.countActive(db, benef.id)).toBe(1);

      const list = await repo.listByBeneficiary(db, benef.id);
      expect(list.map((e) => e.id).sort()).toEqual([open.id, closed.id].sort());
      // open (status 'closed' < 'open' alpha → closed first); both present.
      expect(list).toHaveLength(2);
    });
  });

  it('update mutates the enrollment', async () => {
    await withRollback(async (tx) => {
      const db = asDb(tx);
      const benef = await seedBeneficiary(tx);
      const center = await seedCenter(tx, 'cen-upd');
      const enr = await repo.create(db, { beneficiaryId: benef.id, centerId: center.id });

      const updated = await repo.update(db, enr.id, { status: 'closed', closeReason: 'done' });
      expect(updated.status).toBe('closed');
      expect(updated.closeReason).toBe('done');
      // closed → no longer "open", excluded from countActive.
      expect(await repo.countActive(db, benef.id)).toBe(0);
    });
  });
});
