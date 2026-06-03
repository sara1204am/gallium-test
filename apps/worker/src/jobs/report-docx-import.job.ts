import { Worker } from 'bullmq';
import { redis } from '../redis';
import { logger } from '../logger';
import { processDocxImport, type DocxImportJobData } from './report-docx-import.processor';

export const reportDocxImportWorker = new Worker<DocxImportJobData>(
  'report-docx-import',
  processDocxImport,
  { connection: redis, concurrency: 1 }, // LibreOffice is heavy — keep it serial
);

reportDocxImportWorker.on('failed', (job, err) => {
  logger.error({ err, jobId: job?.id }, 'report-docx-import worker failed');
});
