// Repository for library_chunk. Vector ops use raw SQL (pgvector Unsupported type).
// Used by the embed-library job (write) and RAG Q&A service (read).
import { Prisma, type PrismaClient } from '@prisma/client';

export interface LibraryChunkInput {
  libraryId: string;
  chunkIndex: number;
  content: string;
  vectorStr: string; // '[0.1,0.2,...]'
}

export interface RagChunk {
  content: string;
  score: number;
  chunkIndex: number;
}

export async function upsertLibraryChunk(
  prisma: PrismaClient,
  chunk: LibraryChunkInput,
): Promise<void> {
  await prisma.$executeRaw(
    Prisma.sql`
      INSERT INTO library_chunk (id, library_id, chunk_index, content, embedding)
      VALUES (
        gen_random_uuid()::varchar,
        ${chunk.libraryId},
        ${chunk.chunkIndex},
        ${chunk.content},
        ${chunk.vectorStr}::vector
      )
      ON CONFLICT (library_id, chunk_index) DO UPDATE SET
        content   = EXCLUDED.content,
        embedding = EXCLUDED.embedding
    `,
  );
}

export async function upsertLibraryChunks(
  prisma: PrismaClient,
  chunks: LibraryChunkInput[],
): Promise<void> {
  for (const c of chunks) {
    await upsertLibraryChunk(prisma, c);
  }
}

/** Find the K most relevant chunks within a specific library item (for RAG). */
export async function findSimilarChunks(
  prisma: PrismaClient,
  params: { libraryId: string; vectorStr: string; limit?: number },
): Promise<RagChunk[]> {
  const limit = params.limit ?? 5;
  type Row = { content: string; score: number; chunk_index: number };
  const rows = await prisma.$queryRaw<Row[]>(
    Prisma.sql`
      SELECT content,
             (1 - (embedding <=> ${params.vectorStr}::vector))::float AS score,
             chunk_index
      FROM   library_chunk
      WHERE  library_id = ${params.libraryId}
        AND  embedding  IS NOT NULL
      ORDER  BY embedding <=> ${params.vectorStr}::vector
      LIMIT  ${limit}
    `,
  );
  return rows.map((r) => ({ content: r.content, score: r.score, chunkIndex: r.chunk_index }));
}

/** Find similar library items using the source item's embedding (for "Related resources"). */
export async function findRelatedLibraryItems(
  prisma: PrismaClient,
  params: { libraryId: string; vectorStr: string; limit?: number; officeId?: string },
): Promise<{ id: string; name: string; score: number }[]> {
  const limit = params.limit ?? 5;
  type Row = { id: string; name: string; score: number };

  let rows: Row[];
  if (params.officeId) {
    rows = await prisma.$queryRaw<Row[]>(
      Prisma.sql`
        SELECT id, name,
               (1 - (embedding <=> ${params.vectorStr}::vector))::float AS score
        FROM   library
        WHERE  soft_delete = false
          AND  status      = 'published'
          AND  embedding   IS NOT NULL
          AND  id         <> ${params.libraryId}
          AND  office_id   = ${params.officeId}
        ORDER  BY embedding <=> ${params.vectorStr}::vector
        LIMIT  ${limit}
      `,
    );
  } else {
    rows = await prisma.$queryRaw<Row[]>(
      Prisma.sql`
        SELECT id, name,
               (1 - (embedding <=> ${params.vectorStr}::vector))::float AS score
        FROM   library
        WHERE  soft_delete = false
          AND  status      = 'published'
          AND  embedding   IS NOT NULL
          AND  id         <> ${params.libraryId}
        ORDER  BY embedding <=> ${params.vectorStr}::vector
        LIMIT  ${limit}
      `,
    );
  }
  return rows;
}

export async function deleteChunksByLibrary(
  prisma: PrismaClient,
  libraryId: string,
): Promise<void> {
  await prisma.library_chunk.deleteMany({ where: { libraryId } });
}
