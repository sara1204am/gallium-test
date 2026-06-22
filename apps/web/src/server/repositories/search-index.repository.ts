// Repository for the search_index table. All vector operations use raw SQL
// because Prisma does not support the pgvector `vector` type natively.
import { Prisma, type PrismaClient } from '@prisma/client';

export interface SearchHit {
  entityType: string;
  entityId: string;
  score: number;
  excerpt: string;
  officeId: string | null;
}

/** Upsert a search_index row and set its embedding atomically. */
export async function upsertSearchEntry(
  prisma: PrismaClient,
  params: {
    entityType: string;
    entityId: string;
    content: string;
    vectorStr: string; // '[0.1,0.2,...]'
    officeId?: string | null;
  },
): Promise<void> {
  const now = Date.now();
  await prisma.$executeRaw(
    Prisma.sql`
      INSERT INTO search_index (id, entity_type, entity_id, content, embedding, office_id, updated_at)
      VALUES (
        gen_random_uuid()::varchar,
        ${params.entityType},
        ${params.entityId},
        ${params.content},
        ${params.vectorStr}::vector,
        ${params.officeId ?? null},
        ${now}
      )
      ON CONFLICT (entity_type, entity_id) DO UPDATE SET
        content    = EXCLUDED.content,
        embedding  = EXCLUDED.embedding,
        office_id  = EXCLUDED.office_id,
        updated_at = EXCLUDED.updated_at
    `,
  );
}

/** Cosine-similarity search over all indexed entities. Uses replica if available. */
export async function semanticSearch(
  prisma: PrismaClient,
  params: {
    vectorStr: string;
    limit?: number;
    entityTypes?: string[];
    officeId?: string;
  },
  replicaPrisma?: PrismaClient | null,
): Promise<SearchHit[]> {
  // Safety ceiling only — the route handler already clamps to the configurable
  // `search_max_limit`. Raised 100→500 so it never silently caps below a raised
  // setting (fixes the old 50/100 gate disagreement).
  const limit = Math.min(params.limit ?? 20, 500);
  const readClient = replicaPrisma ?? prisma;

  type Row = {
    entity_type: string;
    entity_id: string;
    score: number;
    excerpt: string;
    office_id: string | null;
  };

  let rows: Row[];

  if (params.entityTypes && params.entityTypes.length > 0 && params.officeId) {
    rows = await readClient.$queryRaw<Row[]>(
      Prisma.sql`
        SELECT entity_type, entity_id,
               (1 - (embedding <=> ${params.vectorStr}::vector))::float AS score,
               LEFT(content, 200) AS excerpt,
               office_id
        FROM   search_index
        WHERE  embedding IS NOT NULL
          AND  entity_type = ANY(${params.entityTypes}::text[])
          AND  office_id   = ${params.officeId}
        ORDER  BY embedding <=> ${params.vectorStr}::vector
        LIMIT  ${limit}
      `,
    );
  } else if (params.entityTypes && params.entityTypes.length > 0) {
    rows = await readClient.$queryRaw<Row[]>(
      Prisma.sql`
        SELECT entity_type, entity_id,
               (1 - (embedding <=> ${params.vectorStr}::vector))::float AS score,
               LEFT(content, 200) AS excerpt,
               office_id
        FROM   search_index
        WHERE  embedding IS NOT NULL
          AND  entity_type = ANY(${params.entityTypes}::text[])
        ORDER  BY embedding <=> ${params.vectorStr}::vector
        LIMIT  ${limit}
      `,
    );
  } else if (params.officeId) {
    rows = await readClient.$queryRaw<Row[]>(
      Prisma.sql`
        SELECT entity_type, entity_id,
               (1 - (embedding <=> ${params.vectorStr}::vector))::float AS score,
               LEFT(content, 200) AS excerpt,
               office_id
        FROM   search_index
        WHERE  embedding IS NOT NULL
          AND  office_id = ${params.officeId}
        ORDER  BY embedding <=> ${params.vectorStr}::vector
        LIMIT  ${limit}
      `,
    );
  } else {
    rows = await readClient.$queryRaw<Row[]>(
      Prisma.sql`
        SELECT entity_type, entity_id,
               (1 - (embedding <=> ${params.vectorStr}::vector))::float AS score,
               LEFT(content, 200) AS excerpt,
               office_id
        FROM   search_index
        WHERE  embedding IS NOT NULL
        ORDER  BY embedding <=> ${params.vectorStr}::vector
        LIMIT  ${limit}
      `,
    );
  }

  return rows.map((r) => ({
    entityType: r.entity_type,
    entityId: r.entity_id,
    score: r.score,
    excerpt: r.excerpt,
    officeId: r.office_id,
  }));
}

/** Delete index entries for a specific entity (e.g., on beneficiary delete). */
export async function deleteSearchEntry(
  prisma: PrismaClient,
  entityType: string,
  entityId: string,
): Promise<void> {
  await prisma.search_index.delete({
    where: { entityType_entityId: { entityType, entityId } },
  }).catch(() => {/* row may not exist yet */});
}
