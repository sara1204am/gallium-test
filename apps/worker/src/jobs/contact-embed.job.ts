/**
 * contact-embed.job.ts
 *
 * Generates a pgvector embedding for a contact and upserts it into the
 * `search_index` table so the contact is discoverable via semantic search.
 */
import { Worker } from 'bullmq';
import { Prisma } from '@prisma/client';
import { redis } from '../redis';
import { prisma } from '../prisma';
import { logger } from '../logger';
import { embed, fmtVector } from '../ai/embedding';

interface ContactEmbedJobData {
  contactId: string;
}

function buildContent(c: {
  firstName?: string | null;
  lastName?: string | null;
  email?: string | null;
  phone?: string | null;
  organization?: string | null;
  jobCt?: string | null;
  notes?: string | null;
  contactTypeCt?: string | null;
  tags?: unknown;
}): string {
  const tagList = Array.isArray(c.tags) ? (c.tags as string[]).join(', ') : '';
  const parts = [
    c.firstName && `First name: ${c.firstName}`,
    c.lastName && `Last name: ${c.lastName}`,
    c.email && `Email: ${c.email}`,
    c.phone && `Phone: ${c.phone}`,
    c.organization && `Organization: ${c.organization}`,
    c.jobCt && `Job: ${c.jobCt}`,
    c.contactTypeCt && `Type: ${c.contactTypeCt}`,
    tagList && `Tags: ${tagList}`,
    c.notes && `Notes: ${c.notes}`,
  ].filter(Boolean);
  return parts.join('. ');
}

export const contactEmbedWorker = new Worker<ContactEmbedJobData>(
  'contact-embed',
  async (job) => {
    const { contactId } = job.data;

    const contact = await prisma.address_book.findFirst({
      where: { id: contactId, softDelete: false },
    });
    if (!contact) {
      logger.warn({ contactId }, 'contact-embed: contact not found, skipping');
      return;
    }

    await job.updateProgress(20);

    const content = buildContent(contact);
    if (!content.trim()) {
      logger.warn({ contactId }, 'contact-embed: empty content, skipping');
      return;
    }

    const vector = await embed(content);
    const vectorStr = fmtVector(vector);

    await job.updateProgress(80);

    const now = Date.now();
    await prisma.$executeRaw(
      Prisma.sql`
        INSERT INTO search_index (id, entity_type, entity_id, content, embedding, office_id, updated_at)
        VALUES (gen_random_uuid()::varchar, 'contact', ${contactId}, ${content}, ${vectorStr}::vector, ${contact.officeId ?? null}, ${now})
        ON CONFLICT (entity_type, entity_id) DO UPDATE SET
          content    = EXCLUDED.content,
          embedding  = EXCLUDED.embedding,
          office_id  = EXCLUDED.office_id,
          updated_at = EXCLUDED.updated_at
      `,
    );

    await job.updateProgress(100);
    logger.info({ jobId: job.id, contactId }, 'contact-embed: done');
  },
  { connection: redis, concurrency: 5 },
);

contactEmbedWorker.on('failed', (job, err) => {
  logger.error({ err, jobId: job?.id, data: job?.data }, 'contact-embed: job failed');
});
