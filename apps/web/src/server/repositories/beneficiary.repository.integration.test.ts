import { describe, it, expect } from 'vitest';
import type { PrismaClient, Prisma } from '@prisma/client';
import { describeIntegration, withRollback } from '@/test/integration';
import * as repo from './beneficiary.repository';

// Repo list/find/aggregate fns are typed `PrismaClient`; the harness gives a
// TransactionClient. Runtime-compatible (same query methods incl. $queryRaw),
// so cast once per test. `createBeneficiary` already accepts a TransactionClient.
// Rollback isolates each test → short static `ben-*` values never collide.
const asDb = (tx: Prisma.TransactionClient) => tx as unknown as PrismaClient;

// Beneficiary.officeId is a real FK → seed an office parent first.
async function seedOffice(tx: Prisma.TransactionClient, code: string): Promise<string> {
  const office = await tx.office.create({
    data: { code, name: `Office ${code}`, status: true, updatedAt: Date.now() },
    select: { id: true },
  });
  return office.id;
}

let n = 0;
function mkData(officeId: string, over: Partial<Parameters<typeof repo.createBeneficiary>[1]> = {}) {
  n += 1;
  return {
    firstName: 'First',
    lastName: 'Last',
    email: `ben-${n}-${officeId.slice(0, 6)}@ex.com`,
    username: `ben-user-${n}-${officeId.slice(0, 6)}`,
    passwordHash: 'x',
    officeId,
    ...over,
  };
}

describeIntegration('beneficiary.repository (integration)', () => {
  it('createBeneficiary → findBeneficiaryById round-trip + office scoping', async () => {
    await withRollback(async (tx) => {
      const db = asDb(tx);
      const officeId = await seedOffice(tx, 'ben-rt-off');
      const created = await repo.createBeneficiary(db, mkData(officeId, { genderCt: 'gen-m' }));
      expect(created.id).toBeTruthy();
      expect(created.status).toBe('active');
      expect(created.office).toMatchObject({ id: officeId });

      expect(await repo.findBeneficiaryById(db, created.id)).toMatchObject({ id: created.id });
      // Scope allowlist that includes the office → resolves.
      expect(await repo.findBeneficiaryById(db, created.id, { officeIds: [officeId] })).not.toBeNull();
      // Scope allowlist that excludes the office → blocked.
      expect(await repo.findBeneficiaryById(db, created.id, { officeIds: ['off-other'] })).toBeNull();
    });
  });

  it('updateBeneficiary mutates fields; checkEmail/checkUsername reflect state', async () => {
    await withRollback(async (tx) => {
      const db = asDb(tx);
      const officeId = await seedOffice(tx, 'ben-upd-off');
      const data = mkData(officeId);
      const created = await repo.createBeneficiary(db, data);

      expect(await repo.checkEmailExists(db, data.email)).toBe(true);
      expect(await repo.checkEmailExists(db, data.email, created.id)).toBe(false); // excludeId = self
      expect(await repo.checkUsernameExists(db, data.username)).toBe(true);
      expect(await repo.checkEmailExists(db, 'nobody@ex.com')).toBe(false);

      const updated = await repo.updateBeneficiary(db, created.id, {
        firstName: 'Renamed',
        status: 'suspended',
        tags: ['vip', 'urgent'],
        riskLevelCt: 'high',
      });
      expect(updated).toMatchObject({ firstName: 'Renamed', status: 'suspended', riskLevelCt: 'high' });
      expect(updated.tags).toEqual(['vip', 'urgent']);
    });
  });

  it('softDelete hides from find/list/checkEmail; restore brings it back', async () => {
    await withRollback(async (tx) => {
      const db = asDb(tx);
      const officeId = await seedOffice(tx, 'ben-del-off');
      const data = mkData(officeId);
      const created = await repo.createBeneficiary(db, data);

      await repo.softDeleteBeneficiary(db, created.id);
      expect(await repo.findBeneficiaryById(db, created.id)).toBeNull();
      expect(await repo.findBeneficiaryById(db, created.id, { includeDeleted: true })).not.toBeNull();
      expect(await repo.checkEmailExists(db, data.email)).toBe(false); // soft-deleted excluded

      await repo.restoreBeneficiary(db, created.id);
      expect(await repo.findBeneficiaryById(db, created.id)).not.toBeNull();
    });
  });

  it('listBeneficiaries: search, status filter, office allowlist, soft-delete exclusion', async () => {
    await withRollback(async (tx) => {
      const db = asDb(tx);
      const officeId = await seedOffice(tx, 'ben-list-off');
      const otherOffice = await seedOffice(tx, 'ben-list-oth');

      const alice = await repo.createBeneficiary(
        db,
        mkData(officeId, { firstName: 'AliceUniqList' }),
      );
      const bob = await repo.createBeneficiary(db, mkData(officeId, { firstName: 'BobUniqList' }));
      const elsewhere = await repo.createBeneficiary(
        db,
        mkData(otherOffice, { firstName: 'AliceUniqList' }),
      );
      const gone = await repo.createBeneficiary(db, mkData(officeId, { firstName: 'GhostUniqList' }));
      await repo.softDeleteBeneficiary(db, gone.id);

      // Search matches firstName, soft-deleted excluded.
      const searched = await repo.listBeneficiaries(db, { filters: { search: 'UniqList' } });
      const searchedIds = searched.rows.map((r) => r.id);
      expect(searchedIds).toEqual(expect.arrayContaining([alice.id, bob.id]));
      expect(searchedIds).not.toContain(gone.id);

      // Office allowlist scopes out the other office's beneficiary.
      const scoped = await repo.listBeneficiaries(db, {
        filters: { search: 'AliceUniqList', officeIds: [officeId] },
      });
      const scopedIds = scoped.rows.map((r) => r.id);
      expect(scopedIds).toContain(alice.id);
      expect(scopedIds).not.toContain(elsewhere.id);

      // status filter.
      await repo.updateBeneficiary(db, bob.id, { status: 'inactive' });
      const inactive = await repo.listBeneficiaries(db, {
        filters: { search: 'UniqList', status: 'inactive' },
      });
      expect(inactive.rows.map((r) => r.id)).toEqual([bob.id]);
    });
  });

  it('dashboard aggregations: count / groupByOffice / groupByStatus / groupByRiskLevel', async () => {
    await withRollback(async (tx) => {
      const db = asDb(tx);
      const officeId = await seedOffice(tx, 'ben-agg-off');
      await repo.createBeneficiary(db, mkData(officeId, { riskLevelCt: 'high' }));
      await repo.createBeneficiary(db, mkData(officeId, { riskLevelCt: 'low' }));
      const suspended = await repo.createBeneficiary(db, mkData(officeId, { riskLevelCt: 'low' }));
      await repo.updateBeneficiary(db, suspended.id, { status: 'suspended' });

      expect(await repo.countBeneficiaries(db, { officeIds: [officeId] })).toBe(3);
      expect(await repo.countBeneficiaries(db, { officeIds: [officeId], status: 'suspended' })).toBe(1);

      const byOffice = await repo.groupByOffice(db, { officeIds: [officeId] });
      expect(byOffice).toEqual([{ officeId, count: 3 }]);

      const byStatus = await repo.groupByStatus(db, { officeIds: [officeId] });
      expect(byStatus.find((r) => r.status === 'active')?.count).toBe(2);
      expect(byStatus.find((r) => r.status === 'suspended')?.count).toBe(1);

      const byRisk = await repo.groupByRiskLevel(db, { officeIds: [officeId] });
      expect(byRisk.find((r) => r.riskLevelCt === 'low')?.count).toBe(2);
      expect(byRisk.find((r) => r.riskLevelCt === 'high')?.count).toBe(1);

      const byOfficeRisk = await repo.groupByOfficeRisk(db, { officeIds: [officeId] });
      expect(byOfficeRisk.find((r) => r.riskLevelCt === 'high')).toMatchObject({ officeId, count: 1 });
    });
  });

  it('trendByDay raw-SQL counts today, scoped + unscoped', async () => {
    await withRollback(async (tx) => {
      const db = asDb(tx);
      const officeId = await seedOffice(tx, 'ben-trend-off');
      await repo.createBeneficiary(db, mkData(officeId));
      await repo.createBeneficiary(db, mkData(officeId));

      const today = new Date().toISOString().slice(0, 10);

      const scoped = await repo.trendByDay(db, { officeIds: [officeId], days: 1 });
      expect(scoped.find((r) => r.date === today)?.count).toBe(2);

      // Empty office scope → parameterized IN with sentinel → no rows.
      const none = await repo.trendByDay(db, { officeIds: [], days: 1 });
      expect(none.find((r) => r.date === today)).toBeUndefined();
    });
  });
});
