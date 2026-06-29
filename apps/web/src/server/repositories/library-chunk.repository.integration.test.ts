import { describe, it, expect } from 'vitest';
import { describeIntegration, withRollback } from '@/test/integration';
import * as chunks from './library-chunk.repository';
import * as libRepo from './library.repository';

// library_chunk uses raw Prisma.sql + pgvector. We seed real 1536-dim embeddings
// (the test DB has the `vector` extension) and exercise the cosine-similarity
// paths. A unit-basis vector `[1,0,0,...]` is closest to itself, so ordering is
// deterministic. Each test rolls back — nothing persists.

const CB = 'lib-chunk-cb';

/** Build a 1536-dim pgvector literal with `1` at `axis`, `0` elsewhere. */
function unitVec(axis: number): string {
  const arr = Array(1536).fill('0');
  arr[axis] = '1';
  return `[${arr.join(',')}]`;
}

describeIntegration('library-chunk.repository (integration)', () => {
  it('upsertLibraryChunk inserts then updates on (libraryId, chunkIndex) conflict', async () => {
    await withRollback(async (tx) => {
      const lib = await libRepo.createItem(tx as never, { name: 'ChunkUpUniq', type: 'document', createdBy: CB });
      const vec = unitVec(0);

      await chunks.upsertLibraryChunk(tx as never, { libraryId: lib.id, chunkIndex: 0, content: 'first', vectorStr: vec });
      // conflict on (libraryId, chunkIndex) ⇒ content replaced
      await chunks.upsertLibraryChunk(tx as never, { libraryId: lib.id, chunkIndex: 0, content: 'second', vectorStr: vec });

      const found = await chunks.findSimilarChunks(tx as never, { libraryId: lib.id, vectorStr: vec, limit: 5 });
      expect(found).toHaveLength(1);
      expect(found[0]?.content).toBe('second');
    });
  });

  it('upsertLibraryChunks + findSimilarChunks ranks by cosine similarity within the library', async () => {
    await withRollback(async (tx) => {
      const lib = await libRepo.createItem(tx as never, { name: 'ChunkSimUniq', type: 'document', createdBy: CB });

      await chunks.upsertLibraryChunks(tx as never, [
        { libraryId: lib.id, chunkIndex: 0, content: 'near', vectorStr: unitVec(0) },
        { libraryId: lib.id, chunkIndex: 1, content: 'far', vectorStr: unitVec(1) },
      ]);

      // Query close to axis-0 ⇒ 'near' ranks first.
      const ranked = await chunks.findSimilarChunks(tx as never, { libraryId: lib.id, vectorStr: unitVec(0), limit: 5 });
      expect(ranked.map((c) => c.content)).toEqual(['near', 'far']);
      expect(ranked[0]?.score).toBeGreaterThan(ranked[1]!.score);
      expect(ranked[0]?.chunkIndex).toBe(0);

      // limit caps the result set.
      const limited = await chunks.findSimilarChunks(tx as never, { libraryId: lib.id, vectorStr: unitVec(0), limit: 1 });
      expect(limited).toHaveLength(1);
    });
  });

  it('findSimilarChunks scopes to the given libraryId only', async () => {
    await withRollback(async (tx) => {
      const libA = await libRepo.createItem(tx as never, { name: 'ChunkScopeAUniq', type: 'document', createdBy: CB });
      const libB = await libRepo.createItem(tx as never, { name: 'ChunkScopeBUniq', type: 'document', createdBy: CB });
      await chunks.upsertLibraryChunk(tx as never, { libraryId: libA.id, chunkIndex: 0, content: 'a-content', vectorStr: unitVec(0) });
      await chunks.upsertLibraryChunk(tx as never, { libraryId: libB.id, chunkIndex: 0, content: 'b-content', vectorStr: unitVec(0) });

      const res = await chunks.findSimilarChunks(tx as never, { libraryId: libA.id, vectorStr: unitVec(0), limit: 5 });
      expect(res.map((c) => c.content)).toEqual(['a-content']);
    });
  });

  it('findRelatedLibraryItems returns OTHER published items by embedding, optionally office-scoped', async () => {
    await withRollback(async (tx) => {
      const source = await libRepo.createItem(tx as never, { name: 'RelSrcUniq', type: 'document', createdBy: CB, officeId: 'lib-rel-off' });
      const related = await libRepo.createItem(tx as never, { name: 'RelHitUniq', type: 'document', createdBy: CB, officeId: 'lib-rel-off' });
      const otherOffice = await libRepo.createItem(tx as never, { name: 'RelOtherUniq', type: 'document', createdBy: CB, officeId: 'lib-rel-other' });
      for (const it of [source, related, otherOffice]) {
        await libRepo.setStatus(tx as never, it.id, 'published', CB);
        await libRepo.setLibraryEmbedding(tx as never, it.id, unitVec(0));
      }

      const all = await chunks.findRelatedLibraryItems(tx as never, { libraryId: source.id, vectorStr: unitVec(0), limit: 10 });
      const allIds = all.map((r) => r.id);
      expect(allIds).toContain(related.id);
      expect(allIds).toContain(otherOffice.id);
      expect(allIds).not.toContain(source.id); // excludes the source item itself

      const scoped = await chunks.findRelatedLibraryItems(tx as never, { libraryId: source.id, vectorStr: unitVec(0), limit: 10, officeId: 'lib-rel-off' });
      const scopedIds = scoped.map((r) => r.id);
      expect(scopedIds).toContain(related.id);
      expect(scopedIds).not.toContain(otherOffice.id); // other office filtered out
      expect(scopedIds).not.toContain(source.id);
    });
  });

  it('deleteChunksByLibrary removes all chunks for that library', async () => {
    await withRollback(async (tx) => {
      const lib = await libRepo.createItem(tx as never, { name: 'ChunkDelUniq', type: 'document', createdBy: CB });
      await chunks.upsertLibraryChunks(tx as never, [
        { libraryId: lib.id, chunkIndex: 0, content: 'c0', vectorStr: unitVec(0) },
        { libraryId: lib.id, chunkIndex: 1, content: 'c1', vectorStr: unitVec(1) },
      ]);
      await chunks.deleteChunksByLibrary(tx as never, lib.id);
      const after = await chunks.findSimilarChunks(tx as never, { libraryId: lib.id, vectorStr: unitVec(0), limit: 5 });
      expect(after).toHaveLength(0);
    });
  });
});
