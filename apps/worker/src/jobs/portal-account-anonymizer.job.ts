// Portal v2 — account anonymizer job.
//
// Scans beneficiaries whose GDPR deletion request has passed the 30-day grace
// period and permanently removes their PII. Hard-delete is intentionally NOT
// done so that FK audit trails are preserved.
//
// Triggered by: scheduler (every 24 h) or manually via portalAnonymizerQueue.
import { Worker } from 'bullmq';
import { redis } from '../redis';
import { prisma } from '../prisma';
import { logger } from '../logger';

const QUEUE = 'portal-anonymizer';
const BATCH_SIZE = 50;
const GRACE_PERIOD_DAYS = 30;

interface PortalAnonymizerJobData {
  /** If set, only process this single beneficiary (testing/manual). */
  beneficiaryId?: string;
}

async function anonymizeBatch(ids: string[]): Promise<number> {
  let count = 0;
  for (const id of ids) {
    try {
      await prisma.$transaction(async (tx) => {
        // 1. Delete related PII sub-records.
        await tx.portal_emergency_contact.deleteMany({
          where: { beneficiaryId: id },
        });

        // 2. Overwrite PII on the beneficiary row; bump sessionVersion to
        //    invalidate any tokens that were still valid for this account.
        await tx.beneficiary.update({
          where: { id },
          data: {
            softDelete: true,
            firstName: 'Deleted',
            lastName: 'User',
            email: null,
            username: null,
            password: null,
            phone: null,
            occupation: null,
            addressStreet: null,
            addressCity: null,
            addressState: null,
            addressPostalCode: null,
            addressCountryCt: null,
            emailVerified: false,
            sessionVersion: { increment: 1 },
            updatedAt: Date.now(),
          },
        });
      });
      count++;
    } catch (err) {
      // Log per-row failures so one broken row does not abort the whole batch.
      logger.error({ err, beneficiaryId: id }, 'portal-anonymizer: failed to anonymize row');
    }
  }
  return count;
}

export const portalAccountAnonymizerWorker = new Worker<PortalAnonymizerJobData>(
  QUEUE,
  async (job) => {
    const graceThreshold = new Date(
      Date.now() - GRACE_PERIOD_DAYS * 24 * 60 * 60 * 1000,
    );

    logger.info(
      { jobId: job.id, threshold: graceThreshold.toISOString() },
      'portal-anonymizer: starting sweep',
    );

    let totalProcessed = 0;

    if (job.data.beneficiaryId) {
      // Manual single-beneficiary path.
      const row = await prisma.beneficiary.findUnique({
        where: { id: job.data.beneficiaryId },
        select: { id: true, softDelete: true, deletionRequestedAt: true },
      });

      if (
        !row ||
        row.softDelete ||
        !row.deletionRequestedAt ||
        row.deletionRequestedAt.getTime() >= graceThreshold.getTime()
      ) {
        logger.info(
          { beneficiaryId: job.data.beneficiaryId },
          'portal-anonymizer: single row skipped (not eligible)',
        );
        return;
      }

      totalProcessed = await anonymizeBatch([row.id]);
    } else {
      // Batch sweep.
      let cursor: string | undefined;
      for (;;) {
        const rows = await prisma.beneficiary.findMany({
          where: {
            softDelete: false,
            deletionRequestedAt: { not: null, lt: graceThreshold },
          },
          select: { id: true },
          take: BATCH_SIZE,
          ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
          orderBy: { id: 'asc' },
        });

        if (rows.length === 0) break;

        const ids = rows.map((r) => r.id);
        const batchCount = await anonymizeBatch(ids);
        totalProcessed += batchCount;

        if (rows.length < BATCH_SIZE) break;
        cursor = rows[rows.length - 1]!.id;
      }
    }

    logger.info(
      { jobId: job.id, totalProcessed },
      'portal-anonymizer: sweep complete',
    );
  },
  { connection: redis, concurrency: 1 },
);

portalAccountAnonymizerWorker.on('failed', (job, err) => {
  logger.error({ err, jobId: job?.id }, 'portal-anonymizer job failed');
});
