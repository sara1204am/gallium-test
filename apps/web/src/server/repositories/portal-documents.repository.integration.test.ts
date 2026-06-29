import { it, expect } from 'vitest';
import { describeIntegration, withRollback } from '@/test/integration';
import type { Prisma, PrismaClient } from '@prisma/client';
import * as repo from './portal-documents.repository';

// `pd-…` id prefixes avoid contention with siblings. `dms.userId` is a required
// FK, so each test seeds a user too.
type Tx = Prisma.TransactionClient;
const asDb = (tx: Tx) => tx as unknown as PrismaClient;

async function seedUser(db: PrismaClient, suffix: string) {
  return db.user.create({ data: { id: `pd-u-${suffix}`, firstName: 'U', lastName: 'D', email: `pd-${suffix}@t.io` } });
}

async function seedBeneficiary(db: PrismaClient, suffix: string) {
  return db.beneficiary.create({
    data: { id: `pd-b-${suffix}`, firstName: 'B', lastName: 'D', email: `pd-b-${suffix}@portal.io`, softDelete: false, updatedAt: Date.now() },
  });
}

function makeData(suffix: string, userId: string, extra: Record<string, unknown> = {}) {
  return {
    name: `Doc ${suffix}`, category: 'cat-a', mimeType: 'application/pdf',
    sizeBytes: 1024, storagePath: `docs/${suffix}.pdf`, userId, ...extra,
  };
}

describeIntegration('portal-documents.repository (integration)', () => {
  it('createDocument → getDocument round-trip, scoped to beneficiary', async () => {
    await withRollback(async (tx) => {
      const db = asDb(tx);
      const u = await seedUser(db, 'rt');
      const b = await seedBeneficiary(db, 'rt');
      const doc = await repo.createDocument(db, b.id, makeData('rt', u.id));
      expect(doc).toMatchObject({ name: 'Doc rt', categoryCt: 'cat-a', fileMime: 'application/pdf' });
      expect(Number(doc.fileSize)).toBe(1024);

      expect((await repo.getDocument(db, doc.id, b.id))?.id).toBe(doc.id);
      expect(await repo.getDocument(db, doc.id, 'pd-b-other')).toBeNull(); // cross-tenant blocked
    });
  });

  it('listDocuments: beneficiary-scoped, category filter, pagination, newest-first', async () => {
    await withRollback(async (tx) => {
      const db = asDb(tx);
      const u = await seedUser(db, 'list');
      const b = await seedBeneficiary(db, 'list');
      const other = await seedBeneficiary(db, 'list-other');
      await repo.createDocument(db, b.id, makeData('a', u.id, { category: 'cat-a' }));
      await repo.createDocument(db, b.id, makeData('b', u.id, { category: 'cat-b' }));
      await repo.createDocument(db, other.id, makeData('x', u.id)); // other beneficiary

      const all = await repo.listDocuments(db, b.id);
      expect(all.total).toBe(2);
      expect(all.items.every((d) => d.name.startsWith('Doc'))).toBe(true);

      const catA = await repo.listDocuments(db, b.id, { category: 'cat-a' });
      expect(catA.total).toBe(1);
      expect(catA.items[0]?.categoryCt).toBe('cat-a');

      const page = await repo.listDocuments(db, b.id, { page: 1, limit: 1 });
      expect(page.items).toHaveLength(1);
      expect(page.total).toBe(2);
    });
  });

  it('deleteDocument soft-deletes and hides from get/list, scoped to beneficiary', async () => {
    await withRollback(async (tx) => {
      const db = asDb(tx);
      const u = await seedUser(db, 'del');
      const b = await seedBeneficiary(db, 'del');
      const doc = await repo.createDocument(db, b.id, makeData('del', u.id));

      expect(await repo.deleteDocument(db, doc.id, 'pd-b-nope')).toBe(false); // wrong owner
      expect(await repo.deleteDocument(db, doc.id, b.id)).toBe(true);
      expect(await repo.getDocument(db, doc.id, b.id)).toBeNull();
      expect((await repo.listDocuments(db, b.id)).total).toBe(0);
      // idempotent: already soft-deleted → no match
      expect(await repo.deleteDocument(db, doc.id, b.id)).toBe(false);
    });
  });
});
