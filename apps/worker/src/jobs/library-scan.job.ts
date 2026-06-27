// library-scan: async virus scan for the Library Direct File Upload feature.
//
// Producer: apps/web/src/server/queues/library-scan.queue.ts (enqueued by
// `confirmFileUpload` / `completeMultipartUpload` after magic-byte validation).
//
// Steps: stream the object from MinIO → scanner.scanStream() → update
// library.scanStatus → write the dual audit trail (library_log activity feed +
// entity_audit_log security trail, attributed to the `system:library-scan`
// user) → notify the uploader over WebSocket.
//
// Mirrors apps/worker/src/jobs/dms-scan.job.ts. The DMS scan job still carries
// the old filename stub; migrating it onto this real scanner adapter is a
// tracked follow-up, explicitly out of scope for the Library Upload stream.
import { Worker } from 'bullmq';
import type { Prisma } from '@prisma/client';
import type { LibraryScanJobData } from '@ga10/shared';
import { redis } from '../redis';
import { prisma } from '../prisma';
import { hub } from '../ws/hub';
import { logger } from '../logger';
import { getFile } from '../storage';
import { scanner } from '../scan';

// The worker runs outside the request context, so the Prisma audit extension's
// AsyncLocalStorage userId is never set here. Attribute the scan write to a
// stable synthetic system user instead.
const SYSTEM_USER = 'system:library-scan';

export const libraryScanWorker = new Worker<LibraryScanJobData>(
  'library-scan',
  async (job) => {
    const { libraryId, fileKey, fileName, userId } = job.data;

    await job.updateProgress(10);

    // Stream the object straight from MinIO into the scanner — no full buffer.
    const stream = await getFile(fileKey);
    const result = await scanner.scanStream(stream);
    const scanStatus = result.status; // 'CLEAN' | 'INFECTED'

    await job.updateProgress(70);

    // ── Update the library item's scan status ──
    // `library.updatedAt` is a Float of epoch *seconds* — the web service
    // (`library.service.ts`) and the `library-expiry` scheduler both write
    // `Date.now() / 1000`. Match that unit here.
    await prisma.library.update({
      where: { id: libraryId },
      data: { scanStatus, updatedAt: Date.now() / 1000 },
    });

    // ── Dual audit trail ──
    // 1. library_log — the per-item, user-facing activity feed.
    const logMetadata: Prisma.InputJsonValue = {
      fileName,
      ...(result.signature ? { signature: result.signature } : {}),
    };
    await prisma.library_log.create({
      data: {
        libraryId,
        userId: SYSTEM_USER,
        actionType: scanStatus === 'INFECTED' ? 'scan_infected' : 'scan_clean',
        metadata: logMetadata,
      },
    });

    // 2. entity_audit_log — the immutable security trail. The worker's Prisma
    //    client is not wrapped with the audit extension, so write the row
    //    directly, attributed to the system user (same shape entity-audit.job
    //    produces).
    await prisma.entity_audit_log.create({
      data: {
        model: 'library',
        entityId: libraryId,
        operation: 'update',
        userId: SYSTEM_USER,
        diffJson: { data: { scanStatus } } as Prisma.InputJsonValue,
      },
    });

    await job.updateProgress(90);

    // ── Notify the uploader over WebSocket ──
    hub.emit(`user:${userId}`, 'notification:new', {
      id: libraryId,
      title:
        scanStatus === 'INFECTED'
          ? 'File blocked — virus detected'
          : 'File scan complete',
      body:
        scanStatus === 'INFECTED'
          ? `"${fileName}" has been quarantined.`
          : `"${fileName}" passed the scan and is ready to download.`,
      level: scanStatus === 'INFECTED' ? 'error' : 'success',
    });

    await job.updateProgress(100);

    logger.info(
      { jobId: job.id, libraryId, scanStatus, signature: result.signature },
      'library-scan: complete',
    );
  },
  { connection: redis, concurrency: 3 },
);

libraryScanWorker.on('failed', async (job, err) => {
  logger.error({ err, jobId: job?.id, data: job?.data }, 'library-scan: job failed');
  if (!job?.data) return;
  const { libraryId, fileName, userId } = job.data;
  try {
    await prisma.library.update({
      where: { id: libraryId },
      data: { scanStatus: 'FAILED', updatedAt: Date.now() / 1000 },
    });
    hub.emit(`user:${userId}`, 'notification:new', {
      id: libraryId,
      title: 'File scan failed',
      body: `Could not scan "${fileName}". Please try uploading again.`,
      level: 'error',
    });
  } catch (updateErr) {
    logger.error({ updateErr, libraryId }, 'library-scan: failed to update status on job failure');
  }
});
