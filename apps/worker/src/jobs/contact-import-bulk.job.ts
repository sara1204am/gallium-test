/**
 * contact-import-bulk.job.ts
 *
 * Processes a large import batch asynchronously.  The Route Handler enqueues
 * this job (instead of running inline) when the row count exceeds the sync
 * threshold (e.g. >500 rows).  Progress is reported via job.updateProgress
 * and can be polled by the client through BullMQ's board or a dedicated route.
 */
import { Worker } from 'bullmq';
import { Prisma } from '@prisma/client';
import { redis } from '../redis';
import { prisma } from '../prisma';
import { logger } from '../logger';

interface ImportRow {
  firstName: string;
  lastName: string;
  email?: string;
  phone?: string;
  organization?: string;
  address?: string;
  contactTypeCt?: string;
  officeId?: string;
  notes?: string;
  tags?: string[];
  languagePref?: string;
}

interface ContactImportBulkJobData {
  rows: ImportRow[];
  strategy: 'skip' | 'overwrite' | 'merge';
  officeId?: string;
  userId: string;
}

const BATCH_SIZE = 50;

export const contactImportBulkWorker = new Worker<ContactImportBulkJobData>(
  'contact-import-bulk',
  async (job) => {
    const { rows, strategy, officeId, userId } = job.data;
    let created = 0;
    let updated = 0;
    let skipped = 0;

    for (let i = 0; i < rows.length; i += BATCH_SIZE) {
      const batch = rows.slice(i, i + BATCH_SIZE);

      await Promise.all(
        batch.map(async (row) => {
          const where = row.email
            ? { email: row.email, ...(officeId ? { officeId } : {}) }
            : null;

          const existing = where
            ? await prisma.address_book.findFirst({ where })
            : null;

          if (existing) {
            if (strategy === 'skip') {
              skipped += 1;
              return;
            }

            const data =
              strategy === 'overwrite'
                ? {
                    firstName: row.firstName,
                    lastName: row.lastName,
                    phone: row.phone ?? existing.phone,
                    organization: row.organization ?? existing.organization,
                    address: row.address ?? existing.address,
                    contactTypeCt: row.contactTypeCt ?? existing.contactTypeCt,
                    notes: row.notes ?? existing.notes,
                    tags: (row.tags ?? existing.tags) as Prisma.InputJsonValue,
                    languagePref: row.languagePref ?? existing.languagePref,
                    updatedBy: userId,
                  }
                : {
                    // merge: only overwrite if incoming value is non-empty
                    firstName: row.firstName || existing.firstName,
                    lastName: row.lastName || existing.lastName,
                    phone: row.phone || existing.phone,
                    organization: row.organization || existing.organization,
                    address: row.address || existing.address,
                    contactTypeCt: row.contactTypeCt || existing.contactTypeCt,
                    notes: row.notes || existing.notes,
                    tags: (row.tags?.length
                      ? [...new Set([...(existing.tags as string[]), ...row.tags])]
                      : existing.tags) as Prisma.InputJsonValue,
                    languagePref: row.languagePref || existing.languagePref,
                    updatedBy: userId,
                  };

            await prisma.address_book.update({ where: { id: existing.id }, data });
            updated += 1;
          } else {
            await prisma.address_book.create({
              data: {
                id: `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`,
                firstName: row.firstName,
                lastName: row.lastName,
                email: row.email,
                phone: row.phone,
                organization: row.organization,
                address: row.address,
                contactTypeCt: row.contactTypeCt,
                officeId: row.officeId ?? officeId,
                notes: row.notes,
                tags: (row.tags ?? []) as Prisma.InputJsonValue,
                languagePref: row.languagePref,
                createdBy: userId,
                updatedBy: userId,
              },
            });
            created += 1;
          }
        }),
      );

      const pct = Math.floor(((i + batch.length) / rows.length) * 100);
      await job.updateProgress(pct);
    }

    logger.info(
      { jobId: job.id, userId, created, updated, skipped, total: rows.length },
      'contact-import-bulk: done',
    );

    return { created, updated, skipped };
  },
  { connection: redis, concurrency: 2 },
);

contactImportBulkWorker.on('failed', (job, err) => {
  logger.error({ err, jobId: job?.id }, 'contact-import-bulk: job failed');
});
