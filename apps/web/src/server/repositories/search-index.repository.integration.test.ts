import { describe, it, expect } from 'vitest';
import type { PrismaClient, Prisma } from '@prisma/client';
import { describeIntegration, withRollback } from '@/test/integration';
import * as repo from './search-index.repository';

// All fns are typed `PrismaClient`; the harness gives a TransactionClient.
// The raw $executeRaw/$queryRaw run on the SAME connection as the tx, so rows
// written via upsertSearchEntry ARE visible to semanticSearch in-tx (and roll
// back cleanly). Cast once per test. Prefix `si-*` keeps entities distinct.
const asDb = (tx: Prisma.TransactionClient) => tx as unknown as PrismaClient;

// embedding is vector(1536); build a one-hot string so cosine ordering is
// deterministic (closer to its own axis → higher score).
function vec(hot: number): string {
  const arr = new Array(1536).fill(0);
  arr[hot] = 1;
  return `[${arr.join(',')}]`;
}

describeIntegration('search-index.repository (integration)', () => {
  it('upsertSearchEntry inserts then updates on conflict (entityType,entityId)', async () => {
    await withRollback(async (tx) => {
      const db = asDb(tx);
      await repo.upsertSearchEntry(db, {
        entityType: 'beneficiary',
        entityId: 'si-up-1',
        content: 'first content',
        vectorStr: vec(0),
        officeId: 'si-off-a',
      });
      let hits = await repo.semanticSearch(db, { vectorStr: vec(0), limit: 10 });
      expect(hits.find((h) => h.entityId === 'si-up-1')).toMatchObject({
        entityType: 'beneficiary',
        excerpt: 'first content',
        officeId: 'si-off-a',
      });

      // Same (entityType,entityId) → ON CONFLICT updates content + office.
      await repo.upsertSearchEntry(db, {
        entityType: 'beneficiary',
        entityId: 'si-up-1',
        content: 'updated content',
        vectorStr: vec(0),
        officeId: 'si-off-b',
      });
      hits = await repo.semanticSearch(db, { vectorStr: vec(0), limit: 10 });
      const got = hits.filter((h) => h.entityId === 'si-up-1');
      expect(got).toHaveLength(1); // upsert, not duplicate insert
      expect(got[0]).toMatchObject({ excerpt: 'updated content', officeId: 'si-off-b' });
    });
  });

  it('semanticSearch: cosine ordering, entityType filter, office filter, limit', async () => {
    await withRollback(async (tx) => {
      const db = asDb(tx);
      await repo.upsertSearchEntry(db, { entityType: 'beneficiary', entityId: 'si-near', content: 'near', vectorStr: vec(5), officeId: 'si-o1' });
      await repo.upsertSearchEntry(db, { entityType: 'beneficiary', entityId: 'si-far', content: 'far', vectorStr: vec(900), officeId: 'si-o1' });
      await repo.upsertSearchEntry(db, { entityType: 'note', entityId: 'si-note', content: 'note', vectorStr: vec(5), officeId: 'si-o2' });

      // Query closest to si-near's axis → it ranks first.
      const ranked = await repo.semanticSearch(db, { vectorStr: vec(5), limit: 50 });
      const idx = (id: string) => ranked.findIndex((h) => h.entityId === id);
      expect(idx('si-near')).toBeGreaterThanOrEqual(0);
      expect(idx('si-near')).toBeLessThan(idx('si-far'));
      // Score is cosine similarity in [-1, 1]; exact axis match ≈ 1.
      expect(ranked[idx('si-near')]?.score).toBeGreaterThan(0.99);

      // entityType filter excludes the note.
      const benefOnly = await repo.semanticSearch(db, { vectorStr: vec(5), entityTypes: ['beneficiary'] });
      expect(benefOnly.map((h) => h.entityId)).not.toContain('si-note');

      // office filter narrows to o2.
      const o2 = await repo.semanticSearch(db, { vectorStr: vec(5), officeId: 'si-o2' });
      expect(o2.map((h) => h.entityId)).toEqual(['si-note']);

      // entityTypes + officeId combined (the first SQL branch).
      const combo = await repo.semanticSearch(db, { vectorStr: vec(5), entityTypes: ['beneficiary'], officeId: 'si-o1' });
      expect(combo.map((h) => h.entityId).sort()).toEqual(['si-far', 'si-near']);

      // limit caps results.
      const capped = await repo.semanticSearch(db, { vectorStr: vec(5), limit: 1 });
      expect(capped).toHaveLength(1);
    });
  });

  it('deleteSearchEntry removes the row; missing row is a no-op', async () => {
    await withRollback(async (tx) => {
      const db = asDb(tx);
      await repo.upsertSearchEntry(db, { entityType: 'beneficiary', entityId: 'si-del', content: 'x', vectorStr: vec(7) });
      await repo.deleteSearchEntry(db, 'beneficiary', 'si-del');
      const hits = await repo.semanticSearch(db, { vectorStr: vec(7), limit: 50 });
      expect(hits.map((h) => h.entityId)).not.toContain('si-del');

      // Deleting a non-existent row swallows the error (no throw).
      await expect(repo.deleteSearchEntry(db, 'beneficiary', 'si-never')).resolves.toBeUndefined();
    });
  });
});
