// Portal v2 — data export job (placeholder, Phase 7).
//
// TODO Phase 7 complete: Generate a ZIP of all beneficiary data for GDPR export.
// Real implementation requires: collecting beneficiary rows, form submissions,
// notifications, support tickets, documents, then zipping and storing the
// result in MinIO with a signed download URL.
//
// For now: creates a portal_notification with type='data_export_ready' so the
// portal UI can show a "your export is ready" banner.
import { Worker } from 'bullmq';
import { redis } from '../redis';
import { prisma } from '../prisma';
import { logger } from '../logger';

const QUEUE = 'portal-data-export';

export interface PortalDataExportJobData {
  beneficiaryId: string;
}

export async function processDataExport(beneficiaryId: string): Promise<void> {
  // Placeholder — real implementation requires file generation.
  await prisma.portal_notification.create({
    data: {
      beneficiaryId,
      type: 'data_export_ready',
      title: 'Your data export is ready',
      body: 'Your personal data export has been prepared. (Placeholder — full export coming soon.)',
      link: null,
    },
  });
  logger.info({ beneficiaryId }, 'portal-data-export: placeholder notification created');
}

export const portalDataExportWorker = new Worker<PortalDataExportJobData>(
  QUEUE,
  async (job) => {
    const { beneficiaryId } = job.data;
    logger.info({ jobId: job.id, beneficiaryId }, 'portal-data-export: processing');
    await processDataExport(beneficiaryId);
    logger.info({ jobId: job.id, beneficiaryId }, 'portal-data-export: done');
  },
  { connection: redis, concurrency: 2 },
);

portalDataExportWorker.on('failed', (job, err) => {
  logger.error({ err, jobId: job?.id }, 'portal-data-export job failed');
});
