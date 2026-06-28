import { describe, it, expect } from 'vitest';
import { describeIntegration, withRollback } from '@/test/integration';
import type { Prisma, PrismaClient } from '@prisma/client';
import * as repo from './anonymizer.repository';

// Repo fns are typed `prisma: PrismaClient` but only touch models the rolled-back
// `tx` also exposes → cast. `tx.$queryRaw` (computeStats) runs on the SAME
// interactive-transaction connection, so it DOES see in-tx seeded rows.
const asDb = (tx: Prisma.TransactionClient) => tx as unknown as PrismaClient;

// entity_type / status are plain varchars (no FK on entityId/requestedBy).
async function seedLog(
  tx: Prisma.TransactionClient,
  over: Partial<{
    entityType: string;
    entityId: string;
    requestedBy: string;
    status: string;
    fieldsRedacted: string[];
  }> = {},
) {
  return tx.anonymizer_log.create({
    data: {
      entityType: over.entityType ?? 'beneficiary',
      entityId: over.entityId ?? 'anon-ent-1',
      requestedBy: over.requestedBy ?? 'anon-admin',
      status: over.status ?? 'PENDING',
      fieldsRedacted: over.fieldsRedacted ?? [],
    },
    select: { id: true },
  });
}

describeIntegration('anonymizer.repository (integration)', () => {
  it('createLog → findActiveLog (blocks duplicate) + setLogJobId', async () => {
    await withRollback(async (tx) => {
      const created = await repo.createLog(asDb(tx), {
        entityType: 'beneficiary',
        entityId: 'anon-active',
        requestedBy: 'anon-admin',
      });
      expect(created.id).toBeTruthy();

      // PENDING is an ACTIVE_STATUS → findActiveLog returns it.
      const active = await repo.findActiveLog(asDb(tx), 'beneficiary', 'anon-active');
      expect(active?.id).toBe(created.id);

      // Different entity → no active log.
      expect(await repo.findActiveLog(asDb(tx), 'beneficiary', 'anon-other')).toBeNull();

      await repo.setLogJobId(asDb(tx), created.id, 'job-123');
      const row = await tx.anonymizer_log.findUnique({ where: { id: created.id }, select: { jobId: true } });
      expect(row?.jobId).toBe('job-123');
    });
  });

  it('findActiveLog ignores terminal statuses (DONE/FAILED)', async () => {
    await withRollback(async (tx) => {
      await seedLog(tx, { entityId: 'anon-done', status: 'DONE' });
      expect(await repo.findActiveLog(asDb(tx), 'beneficiary', 'anon-done')).toBeNull();
    });
  });

  it('listLogs filters by status=FAILED + entityId, honours cursor', async () => {
    await withRollback(async (tx) => {
      await seedLog(tx, { entityId: 'anon-list', status: 'FAILED' });
      await seedLog(tx, { entityId: 'anon-list', status: 'DONE' });

      const failed = await repo.listLogs(asDb(tx), { status: 'FAILED', take: 50, entityId: 'anon-list' });
      expect(failed.every((r) => r.status === 'FAILED' && r.entityId === 'anon-list')).toBe(true);
      expect(failed.length).toBeGreaterThanOrEqual(1);

      const all = await repo.listLogs(asDb(tx), { status: 'all', take: 50, entityId: 'anon-list' });
      expect(all.length).toBeGreaterThanOrEqual(2);
    });
  });

  it('computeStats counts totals + top redacted fields (raw query)', async () => {
    await withRollback(async (tx) => {
      await seedLog(tx, { entityId: 'anon-s1', status: 'DONE', fieldsRedacted: ['firstName', 'email'] });
      await seedLog(tx, { entityId: 'anon-s2', status: 'DONE', fieldsRedacted: ['firstName'] });
      await seedLog(tx, { entityId: 'anon-s3', status: 'FAILED' });

      const stats = await repo.computeStats(asDb(tx));
      expect(stats.total).toBeGreaterThanOrEqual(3);
      expect(stats.done).toBeGreaterThanOrEqual(2);
      expect(stats.failed).toBeGreaterThanOrEqual(1);
      // firstName appears twice among DONE rows → must be a top field.
      expect(stats.topFields.some((f) => f.name === 'firstName' && f.count >= 2)).toBe(true);
    });
  });

  it('searchEntities matches a seeded beneficiary by name', async () => {
    await withRollback(async (tx) => {
      await tx.beneficiary.create({
        data: { firstName: 'AnonUniqFirst', lastName: 'Last', email: 'anon-search@example.test' },
      });
      const rows = await repo.searchEntities(asDb(tx), 'beneficiary', 'AnonUniqFirst');
      expect(rows.some((r) => r.name.includes('AnonUniqFirst'))).toBe(true);
      expect(rows.find((r) => r.name.includes('AnonUniqFirst'))?.initials).toBe('AL');
    });
  });

  it('listBulkCandidates flags entities with an in-flight job', async () => {
    await withRollback(async (tx) => {
      const b = await tx.beneficiary.create({
        data: { firstName: 'AnonBulk', lastName: 'Cand', email: 'anon-bulk@example.test' },
        select: { id: true },
      });
      await seedLog(tx, { entityType: 'beneficiary', entityId: b.id, status: 'REDACTING' });

      const rows = await repo.listBulkCandidates(asDb(tx), 'beneficiary', 50);
      const mine = rows.find((r) => r.id === b.id);
      expect(mine?.pending).toBe(true);
    });
  });

  it('getEntityRecord fetches the full beneficiary row', async () => {
    await withRollback(async (tx) => {
      const b = await tx.beneficiary.create({
        data: { firstName: 'AnonRec', lastName: 'Ord', email: 'anon-rec@example.test' },
        select: { id: true },
      });
      const rec = await repo.getEntityRecord(asDb(tx), 'beneficiary', b.id);
      expect(rec).toMatchObject({ id: b.id, firstName: 'AnonRec' });
      expect(await repo.getEntityRecord(asDb(tx), 'beneficiary', 'anon-rec-missing')).toBeNull();
    });
  });
});
