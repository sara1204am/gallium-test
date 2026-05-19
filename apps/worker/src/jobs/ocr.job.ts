import { Worker } from 'bullmq';
import Tesseract from 'tesseract.js';
import { redis } from '../redis';
import { logger } from '../logger';
import { hub } from '../ws/hub';
import { getFile } from '../storage';
import type { Readable } from 'node:stream';

// Job payload shape — mirrors `OcrJobData` declared by the web app's
// `ocr.queue.ts` producer. Kept local so the worker has no cross-app import
// into `apps/web` (the `@/` path alias does not resolve from this package).
interface OcrJobData {
  fileKey: string;
  fileName: string;
  userId: string;
  officeId: string;
}

// `storage.getFile` resolves to a Node `Readable` (the S3 SDK response body),
// not a Web `ReadableStream` — consume it as an async iterable.
async function streamToBuffer(stream: Readable): Promise<Buffer> {
  const chunks: Buffer[] = [];
  for await (const chunk of stream) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk as Uint8Array));
  }
  return Buffer.concat(chunks);
}

export const ocrWorker = new Worker<OcrJobData>(
  'ocr',
  async (job) => {
    const { fileKey, fileName, userId, officeId } = job.data;
    const channel = `user:${userId}`;

    try {
      await job.updateProgress(10);
      logger.info({ jobId: job.id, fileKey, fileName }, 'ocr: starting');

      // Fetch file from storage
      const stream = await getFile(fileKey);
      const buffer = await streamToBuffer(stream);
      await job.updateProgress(40);

      // Extract text using Tesseract
      logger.info({ jobId: job.id }, 'ocr: running tesseract');
      const result = await Tesseract.recognize(buffer, 'eng');
      const text = result.data.text;
      await job.updateProgress(90);

      logger.info(
        { jobId: job.id, length: text.length, confidence: result.data.confidence },
        'ocr: extraction complete',
      );

      // Notify client via WebSocket
      hub.emit(channel, 'job:complete', {
        jobId: job.id,
        type: 'ocr',
        result: {
          text,
          confidence: result.data.confidence,
          fileName,
        },
      });

      await job.updateProgress(100);
    } catch (err) {
      logger.error({ err, jobId: job.id, fileKey }, 'ocr job failed');
      hub.emit(channel, 'job:error', {
        jobId: job.id,
        type: 'ocr',
        error: err instanceof Error ? err.message : 'Unknown error',
      });
      throw err;
    }
  },
  { connection: redis, concurrency: 1 },
);

ocrWorker.on('failed', (job, err) => {
  logger.error({ err, jobId: job?.id }, 'ocr job failed');
});
