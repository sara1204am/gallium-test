import { Worker } from 'bullmq';
import { redis } from '../redis';
import { prisma } from '../prisma';
import { hub } from '../ws/hub';
import { logger } from '../logger';

interface DmsScanJobData {
  documentId: string;
  filePath: string;
  fileName: string;
  userId: string;
}

// Tier 1 stub — real ClamAV integration lands in Tier 2 (`clamdjs` or TCP socket).
// Marks INFECTED if the filename contains 'eicar' (test string), CLEAN otherwise.
async function runScan(fileName: string): Promise<'CLEAN' | 'INFECTED'> {
  await new Promise((r) => setTimeout(r, 200)); // simulate scan latency
  return /eicar/i.test(fileName) ? 'INFECTED' : 'CLEAN';
}

export const dmsScanWorker = new Worker<DmsScanJobData>(
  'dms-scan',
  async (job) => {
    const { documentId, fileName, userId } = job.data;

    await job.updateProgress(10);
    const scanStatus = await runScan(fileName);
    await job.updateProgress(80);

    await prisma.dms.update({
      where: { id: documentId },
      data: { scanStatus, updatedAt: Date.now() },
    });

    await job.updateProgress(100);

    // Notify the uploader of the scan result via WebSocket.
    hub.emit(`user:${userId}`, 'notification:new', {
      id: documentId,
      title: scanStatus === 'INFECTED' ? 'File blocked — virus detected' : 'File scan complete',
      body: scanStatus === 'INFECTED'
        ? `"${fileName}" has been quarantined.`
        : `"${fileName}" passed the scan and is ready to download.`,
      level: scanStatus === 'INFECTED' ? 'error' : 'success',
    });

    logger.info({ jobId: job.id, documentId, scanStatus }, 'dms-scan: complete');
  },
  { connection: redis, concurrency: 3 },
);

dmsScanWorker.on('failed', (job, err) => {
  logger.error({ err, jobId: job?.id }, 'dms-scan job failed');
});
