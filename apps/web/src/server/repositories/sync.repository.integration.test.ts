import { describe, it, expect } from 'vitest';
import type { PrismaClient, Prisma } from '@prisma/client';
import { describeIntegration, withRollback } from '@/test/integration';
import * as repo from './sync.repository';

// recordOp/recordVersion/recordConflict accept a TransactionClient already;
// the read fns are typed `PrismaClient` but are runtime-compatible → cast.
// Rollback isolates each test → short static `syn-*` ids never collide.
const asDb = (tx: Prisma.TransactionClient) => tx as unknown as PrismaClient;

describeIntegration('sync.repository (integration)', () => {
  it('recordOp → findApplied idempotency round-trip', async () => {
    await withRollback(async (tx) => {
      const db = asDb(tx);
      await repo.recordOp(tx, {
        opId: 'syn-op-1',
        entityType: 'beneficiary',
        entityId: 'syn-ent-1',
        kind: 'update',
        authorId: 'syn-author',
        deviceId: 'syn-dev',
        result: 'applied',
        resultVersion: 3,
      });
      expect(await repo.findApplied(db, 'syn-op-1')).toMatchObject({
        opId: 'syn-op-1',
        result: 'applied',
        resultVersion: 3,
        entityId: 'syn-ent-1',
      });
      expect(await repo.findApplied(db, 'syn-op-missing')).toBeNull();
    });
  });

  it('recordVersion upserts (idempotent) → findSnapshotAtVersion', async () => {
    await withRollback(async (tx) => {
      const db = asDb(tx);
      await repo.recordVersion(tx, 'beneficiary', 'syn-v-ent', 1, { firstName: 'A' });
      // Upsert with update:{} → second call is a no-op, not a unique violation.
      await repo.recordVersion(tx, 'beneficiary', 'syn-v-ent', 1, { firstName: 'IGNORED' });

      const snap = await repo.findSnapshotAtVersion(db, 'beneficiary', 'syn-v-ent', 1);
      expect(snap?.snapshot).toMatchObject({ firstName: 'A' });
      expect(await repo.findSnapshotAtVersion(db, 'beneficiary', 'syn-v-ent', 99)).toBeNull();
    });
  });

  it('pruneVersions keeps the newest N, drops older', async () => {
    await withRollback(async (tx) => {
      const db = asDb(tx);
      for (let v = 1; v <= 5; v += 1) {
        await repo.recordVersion(tx, 'beneficiary', 'syn-prune', v, { v });
      }
      await repo.pruneVersions(db, 'beneficiary', 'syn-prune', 2);
      // Keeps versions 5 and 4 (newest 2); 1–3 dropped.
      expect(await repo.findSnapshotAtVersion(db, 'beneficiary', 'syn-prune', 5)).not.toBeNull();
      expect(await repo.findSnapshotAtVersion(db, 'beneficiary', 'syn-prune', 4)).not.toBeNull();
      expect(await repo.findSnapshotAtVersion(db, 'beneficiary', 'syn-prune', 3)).toBeNull();
      expect(await repo.findSnapshotAtVersion(db, 'beneficiary', 'syn-prune', 1)).toBeNull();
    });
  });

  it('conflict lifecycle: record → list for author → resolve', async () => {
    await withRollback(async (tx) => {
      const db = asDb(tx);
      const c = await repo.recordConflict(tx, {
        opId: 'syn-c-op',
        entityType: 'beneficiary',
        entityId: 'syn-c-ent',
        field: 'firstName',
        baseValue: 'A',
        currentValue: 'B',
        proposedValue: 'C',
        authorId: 'syn-c-author',
      });
      expect(c.id).toBeTruthy();

      const open = await repo.listConflictsForAuthor(db, 'syn-c-author');
      expect(open.map((r) => r.id)).toContain(c.id);
      expect(await repo.findConflictById(db, c.id)).toMatchObject({ field: 'firstName' });

      await repo.resolveConflict(db, c.id, 'kept_current');
      // Resolved conflicts drop out of the author's open list.
      expect(await repo.listConflictsForAuthor(db, 'syn-c-author')).toHaveLength(0);
      expect(await repo.findConflictById(db, c.id)).toMatchObject({ resolution: 'kept_current' });
    });
  });

  it('pullBeneficiaries: office scope, since cursor, soft-delete exclusion, paging', async () => {
    await withRollback(async (tx) => {
      const db = asDb(tx);
      const office = await tx.office.create({
        data: { code: 'syn-pull-off', name: 'O', status: true, updatedAt: Date.now() },
        select: { id: true },
      });
      const otherOffice = await tx.office.create({
        data: { code: 'syn-pull-oth', name: 'O2', status: true, updatedAt: Date.now() },
        select: { id: true },
      });

      const t0 = new Date('2020-01-01T00:00:00Z');
      const t1 = new Date('2020-01-02T00:00:00Z');
      const mk = async (firstName: string, officeId: string, lastSyncedAt: Date, soft = false) =>
        tx.beneficiary.create({
          data: { firstName, officeId, lastSyncedAt, softDelete: soft, updatedAt: Date.now() },
          select: { id: true },
        });

      const a = await mk('syn-a', office.id, t0);
      const b = await mk('syn-b', office.id, t1);
      await mk('syn-other', otherOffice.id, t1); // wrong office
      await mk('syn-gone', office.id, t1, true); // soft-deleted

      // Scoped, no since → both office rows in lastSyncedAt asc order.
      const all = await repo.pullBeneficiaries(db, { officeIds: [office.id], since: null, limit: 50 });
      expect(all.items.map((r) => r.id)).toEqual([a.id, b.id]);
      expect(all.hasMore).toBe(false);
      expect(all.cursor).toBe(t1.toISOString());
      expect(all.items[0]?.data).toMatchObject({ firstName: 'syn-a' });

      // since cursor excludes the row at-or-before it (strict gt).
      const sinceT0 = await repo.pullBeneficiaries(db, { officeIds: [office.id], since: t0, limit: 50 });
      expect(sinceT0.items.map((r) => r.id)).toEqual([b.id]);

      // limit triggers hasMore + slices to limit.
      const paged = await repo.pullBeneficiaries(db, { officeIds: [office.id], since: null, limit: 1 });
      expect(paged.items.map((r) => r.id)).toEqual([a.id]);
      expect(paged.hasMore).toBe(true);

      // '*' wildcard ignores office scoping (sees the other office too).
      const wild = await repo.pullBeneficiaries(db, { officeIds: ['*'], since: null, limit: 50 });
      const wildNames = wild.items.map((r) => r.data.firstName);
      expect(wildNames).toEqual(expect.arrayContaining(['syn-a', 'syn-b', 'syn-other']));
      expect(wildNames).not.toContain('syn-gone'); // soft-deleted always excluded
    });
  });
});
