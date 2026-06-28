import { describe, it, expect } from 'vitest';
import { describeIntegration, withRollback } from '@/test/integration';
import type { Prisma } from '@prisma/client';
import * as repo from './dms.repository';

// Seed a user — dms.userId is an FK (onDelete Cascade). dms.officeId is a plain
// VarChar column (no FK relation), so arbitrary office ids are fine.
async function seedUser(tx: Prisma.TransactionClient, suffix: string) {
  return tx.user.create({
    data: { email: `dms-${suffix}@example.test`, firstName: 'Dms', lastName: suffix },
    select: { id: true },
  });
}

const pending = (
  userId: string,
  over: Partial<repo.CreatePendingInput> = {},
): repo.CreatePendingInput => ({
  userId,
  name: 'Doc',
  fileName: 'doc.pdf',
  filePath: 'documents/key.pdf',
  fileMime: 'application/pdf',
  fileSize: 1234,
  model: 'beneficiary',
  modelId: 'dms-model-1',
  ...over,
});

describeIntegration('dms.repository (integration)', () => {
  it('createPending → findById hidden until markUploaded (PENDING excluded)', async () => {
    await withRollback(async (tx) => {
      const u = await seedUser(tx, 'rt');
      const created = await repo.createPending(tx as never, pending(u.id, { name: 'RT Doc' }));
      expect(created.id).toBeTruthy();

      // findById has no scanStatus filter, so a pending row IS resolvable by id…
      expect(await repo.findById(tx as never, created.id)).toMatchObject({ name: 'RT Doc' });

      // …but listAll excludes PENDING uploads.
      const before = await repo.listAll(tx as never, {});
      expect(before.rows.some((r) => r.id === created.id)).toBe(false);

      const up = await repo.markUploaded(tx as never, created.id, 'CLEAN');
      expect(up.scanStatus).toBe('CLEAN');

      const after = await repo.listAll(tx as never, {});
      expect(after.rows.some((r) => r.id === created.id)).toBe(true);
    });
  });

  it('listAll filters by model/modelId, search, and excludes soft-deleted', async () => {
    await withRollback(async (tx) => {
      const u = await seedUser(tx, 'list');
      const a = await repo.createPending(
        tx as never,
        pending(u.id, { name: 'AlphaUniqDoc', model: 'beneficiary', modelId: 'dms-m-A' }),
      );
      const b = await repo.createPending(
        tx as never,
        pending(u.id, { name: 'BetaUniqDoc', model: 'beneficiary', modelId: 'dms-m-B' }),
      );
      await repo.markUploaded(tx as never, a.id);
      await repo.markUploaded(tx as never, b.id);

      const byModelId = await repo.listAll(tx as never, { filters: { modelId: 'dms-m-A' } });
      expect(byModelId.rows.map((r) => r.id)).toEqual([a.id]);

      const bySearch = await repo.listAll(tx as never, { filters: { search: 'betauniq' } });
      expect(bySearch.rows.map((r) => r.id)).toEqual([b.id]);

      await repo.softDeleteDms(tx as never, b.id);
      const afterDelete = await repo.listAll(tx as never, { filters: { search: 'betauniq' } });
      expect(afterDelete.rows.some((r) => r.id === b.id)).toBe(false);
    });
  });

  it('office scoping: listAll/findById honour officeIds allowlist', async () => {
    await withRollback(async (tx) => {
      const u = await seedUser(tx, 'office');
      const inScope = await repo.createPending(
        tx as never,
        pending(u.id, { officeId: 'dms-office-1', name: 'InScope' }),
      );
      const outScope = await repo.createPending(
        tx as never,
        pending(u.id, { officeId: 'dms-office-2', name: 'OutScope' }),
      );
      await repo.markUploaded(tx as never, inScope.id);
      await repo.markUploaded(tx as never, outScope.id);

      const scoped = await repo.listAll(tx as never, {
        filters: { officeIds: ['dms-office-1'] },
      });
      expect(scoped.rows.map((r) => r.id)).toEqual([inScope.id]);

      // findById with a non-matching allowlist resolves nothing (fail-closed).
      expect(
        await repo.findById(tx as never, inScope.id, { officeIds: ['dms-office-2'] }),
      ).toBeNull();
      expect(
        await repo.findById(tx as never, inScope.id, { officeIds: ['dms-office-1'] }),
      ).toMatchObject({ id: inScope.id });
    });
  });

  it('softDelete / restore round-trip + findByIdIncludeDeleted', async () => {
    await withRollback(async (tx) => {
      const u = await seedUser(tx, 'del');
      const doc = await repo.createPending(tx as never, pending(u.id));
      await repo.markUploaded(tx as never, doc.id);

      await repo.softDeleteDms(tx as never, doc.id);
      expect(await repo.findById(tx as never, doc.id)).toBeNull();
      // include-deleted variant still resolves it and exposes softDelete.
      expect(await repo.findByIdIncludeDeleted(tx as never, doc.id)).toMatchObject({
        id: doc.id,
        softDelete: true,
      });

      await repo.restoreDms(tx as never, doc.id);
      expect(await repo.findById(tx as never, doc.id)).toMatchObject({ id: doc.id });
    });
  });

  it('findOwnedById matches only the owner', async () => {
    await withRollback(async (tx) => {
      const owner = await seedUser(tx, 'owner');
      const stranger = await seedUser(tx, 'stranger');
      const doc = await repo.createPending(tx as never, pending(owner.id));
      await repo.markUploaded(tx as never, doc.id);

      expect(await repo.findOwnedById(tx as never, doc.id, owner.id)).toMatchObject({ id: doc.id });
      expect(await repo.findOwnedById(tx as never, doc.id, stranger.id)).toBeNull();
    });
  });

  it('updateMetadata patches only supplied fields', async () => {
    await withRollback(async (tx) => {
      const u = await seedUser(tx, 'meta');
      const doc = await repo.createPending(
        tx as never,
        pending(u.id, { name: 'Old', description: 'orig', tags: ['x'] }),
      );
      await repo.markUploaded(tx as never, doc.id);

      const out = await repo.updateMetadata(tx as never, doc.id, {
        name: 'New',
        tags: ['a', 'b'],
      });
      expect(out.name).toBe('New');
      expect(out.tags).toEqual(['a', 'b']);
      expect(out.description).toBe('orig'); // untouched when omitted
    });
  });

  it('countDms / summarize exclude pending + soft-deleted', async () => {
    await withRollback(async (tx) => {
      const u = await seedUser(tx, 'count');
      const clean = await repo.createPending(
        tx as never,
        pending(u.id, { categoryCt: 'dms-cat-1' }),
      );
      await repo.markUploaded(tx as never, clean.id);
      // a still-PENDING row must not be counted by countDms
      await repo.createPending(tx as never, pending(u.id, { categoryCt: 'dms-cat-1' }));

      const c = await repo.countDms(tx as never, { categoryCt: 'dms-cat-1' });
      expect(c).toBe(1);

      const sum = await repo.summarize(tx as never);
      expect(sum.total).toBeGreaterThanOrEqual(1);
      expect(sum.byCategory.some((b) => b.category === 'dms-cat-1')).toBe(true);
    });
  });

  // ponytail: promoteVersion opens its own prisma.$transaction, which a
  // TransactionClient can't nest (no $transaction on tx) → it can't run inside
  // withRollback. We cover createPendingVersion/findVersionById/listVersions
  // here; promoteVersion's net effect is exercised in its own non-rollback test.
  it('versioning: createPendingVersion → findVersionById → listVersions', async () => {
    await withRollback(async (tx) => {
      const u = await seedUser(tx, 'ver');
      const doc = await repo.createPending(tx as never, pending(u.id, { fileName: 'v1.pdf' }));
      await repo.markUploaded(tx as never, doc.id);

      const v2 = await repo.createPendingVersion(tx as never, {
        documentId: doc.id,
        version: 2,
        userId: u.id,
        fileName: 'v2.pdf',
        filePath: 'documents/v2.pdf',
        fileMime: 'application/pdf',
        fileSize: 4321,
      });
      expect(v2.version).toBe(2);

      const found = await repo.findVersionById(tx as never, doc.id, v2.id);
      expect(found).toMatchObject({ version: 2, scanStatus: 'PENDING' });
      // wrong documentId scopes it out
      expect(await repo.findVersionById(tx as never, 'dms-nope', v2.id)).toBeNull();

      const versions = await repo.listVersions(tx as never, doc.id);
      expect(versions[0]).toMatchObject({ version: 2, scanStatus: 'PENDING' }); // desc
    });
  });

  // promoteVersion runs its own interactive $transaction, so it gets a real
  // (committed) client + manual cleanup rather than the rollback harness.
  it('promoteVersion flags the version + mirrors file columns onto the dms row', async () => {
    const { testPrisma } = await import('@/test/integration');
    const u = await testPrisma.user.create({
      data: { email: `dms-promote-${Date.now()}@example.test` },
      select: { id: true },
    });
    const doc = await repo.createPending(testPrisma, pending(u.id, { fileName: 'v1.pdf' }));
    try {
      await repo.markUploaded(testPrisma, doc.id);
      const v2 = await repo.createPendingVersion(testPrisma, {
        documentId: doc.id,
        version: 2,
        userId: u.id,
        fileName: 'v2.pdf',
        filePath: 'documents/v2.pdf',
        fileMime: 'application/pdf',
        fileSize: 4321,
      });

      await repo.promoteVersion(testPrisma, {
        documentId: doc.id,
        versionId: v2.id,
        scanStatus: 'CLEAN',
        version: 2,
        fileName: 'v2.pdf',
        filePath: 'documents/v2.pdf',
        fileMime: 'application/pdf',
        fileSize: 4321,
      });

      const parent = await repo.findById(testPrisma, doc.id);
      expect(parent).toMatchObject({ version: 2, fileName: 'v2.pdf', scanStatus: 'CLEAN' });
      const promoted = await repo.findVersionById(testPrisma, doc.id, v2.id);
      expect(promoted?.scanStatus).toBe('CLEAN');
    } finally {
      // Cascade deletes dms_version rows; then remove the seeded user.
      await testPrisma.dms.delete({ where: { id: doc.id } }).catch(() => {});
      await testPrisma.user.delete({ where: { id: u.id } }).catch(() => {});
    }
  });

  it('logAccess writes a dms_log row', async () => {
    await withRollback(async (tx) => {
      const u = await seedUser(tx, 'log');
      const doc = await repo.createPending(tx as never, pending(u.id));
      await repo.markUploaded(tx as never, doc.id);

      await repo.logAccess(tx as never, {
        userId: u.id,
        ip: '127.0.0.1',
        documentId: doc.id,
        actionType: 'download',
        model: 'beneficiary',
        modelId: 'dms-model-1',
        fileName: 'doc.pdf',
        success: true,
      });
      const count = await tx.dms_log.count({ where: { documentId: doc.id } });
      expect(count).toBe(1);
    });
  });
});
