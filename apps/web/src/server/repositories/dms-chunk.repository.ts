// Repository for dms_chunk. Vector ops use raw SQL (pgvector Unsupported type).
import { Prisma, type PrismaClient } from '@prisma/client';

export interface ChunkInput {
  documentId: string;
  chunkIndex: number;
  content: string;
  vectorStr: string; // '[0.1,0.2,...]'
}

/** Upsert a single chunk row with its embedding. */
export async function upsertChunk(prisma: PrismaClient, chunk: ChunkInput): Promise<void> {
  await prisma.$executeRaw(
    Prisma.sql`
      INSERT INTO dms_chunk (id, document_id, chunk_index, content, embedding)
      VALUES (
        gen_random_uuid()::varchar,
        ${chunk.documentId},
        ${chunk.chunkIndex},
        ${chunk.content},
        ${chunk.vectorStr}::vector
      )
      ON CONFLICT (document_id, chunk_index) DO UPDATE SET
        content   = EXCLUDED.content,
        embedding = EXCLUDED.embedding
    `,
  );
}

/** Bulk upsert chunks (sequential to avoid overwhelming the DB). */
export async function upsertChunks(prisma: PrismaClient, chunks: ChunkInput[]): Promise<void> {
  for (const c of chunks) {
    await upsertChunk(prisma, c);
  }
}

/** Delete all chunks for a document (e.g., on DMS delete). */
export async function deleteChunksByDocument(
  prisma: PrismaClient,
  documentId: string,
): Promise<void> {
  await prisma.dms_chunk.deleteMany({ where: { documentId } });
}

/** Count chunks for a document (used by TIER_DELIVERABLES check). */
export async function countChunks(prisma: PrismaClient, documentId: string): Promise<number> {
  return prisma.dms_chunk.count({ where: { documentId } });
}
