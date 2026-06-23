// Generic incremental search-index worker. Consumes `embed-search` jobs enqueued
// by the web Prisma extension on writes to dms/office/user, and keeps
// search_index in sync: embeds + upserts a live row, or removes it when the
// entity was deleted or soft-deleted. Beneficiaries have their own
// `embed-beneficiary` worker; forms/reports are backfill-only.
import { Worker } from 'bullmq';
import { Prisma } from '@prisma/client';
import { redis } from '../redis';
import { prisma } from '../prisma';
import { logger } from '../logger';
import { embed, fmtVector } from '../ai/embedding';

type EntityType = 'dms' | 'office' | 'user';
interface EmbedSearchJobData {
  entityType: EntityType;
  entityId: string;
  op: 'upsert' | 'delete';
}

const join = (...parts: Array<string | null | undefined>) =>
  parts.map((p) => (p ?? '').trim()).filter(Boolean).join(' · ');

/** Fetch a live (non-deleted) entity and build its index content + officeId. */
async function loadEntity(
  type: EntityType,
  id: string,
): Promise<{ content: string; officeId: string | null } | null> {
  if (type === 'dms') {
    const d = await prisma.dms.findFirst({
      where: { id, softDelete: false },
      select: { name: true, description: true, fileName: true, officeId: true },
    });
    return d ? { content: join(d.name, d.description, d.fileName), officeId: d.officeId } : null;
  }
  if (type === 'office') {
    const o = await prisma.office.findFirst({
      where: { id, softDelete: false },
      select: { id: true, name: true, code: true, addressCity: true },
    });
    return o ? { content: join(o.name, o.code, o.addressCity), officeId: o.id } : null;
  }
  const u = await prisma.user.findFirst({
    where: { id, softDelete: false },
    select: { firstName: true, lastName: true, email: true, username: true },
  });
  return u ? { content: join(u.firstName, u.lastName, u.email, u.username), officeId: null } : null;
}

async function removeFromIndex(type: EntityType, id: string): Promise<void> {
  await prisma.$executeRaw(
    Prisma.sql`DELETE FROM search_index WHERE entity_type = ${type} AND entity_id = ${id}`,
  );
}

export const embedSearchWorker = new Worker<EmbedSearchJobData>(
  'embed-search',
  async (job) => {
    const { entityType, entityId, op } = job.data;

    if (op === 'delete') {
      await removeFromIndex(entityType, entityId);
      return;
    }

    const entity = await loadEntity(entityType, entityId);
    if (!entity || !entity.content.trim()) {
      // Gone / soft-deleted / no content → ensure it's not lingering in the index.
      await removeFromIndex(entityType, entityId);
      return;
    }

    const vectorStr = fmtVector(await embed(entity.content));
    const now = Date.now();
    await prisma.$executeRaw(
      Prisma.sql`
        INSERT INTO search_index (id, entity_type, entity_id, content, embedding, office_id, updated_at)
        VALUES (gen_random_uuid()::varchar, ${entityType}, ${entityId}, ${entity.content}, ${vectorStr}::vector, ${entity.officeId}, ${now})
        ON CONFLICT (entity_type, entity_id) DO UPDATE SET
          content    = EXCLUDED.content,
          embedding  = EXCLUDED.embedding,
          office_id  = EXCLUDED.office_id,
          updated_at = EXCLUDED.updated_at
      `,
    );
  },
  { connection: redis, concurrency: 5 },
);

embedSearchWorker.on('failed', (job, err) => {
  logger.error({ err, jobId: job?.id, data: job?.data }, 'embed-search: job failed');
});
