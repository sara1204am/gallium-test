import { Worker } from 'bullmq';
import { redis } from '../redis';
import { prisma } from '../prisma';
import { hub } from '../ws/hub';
import { logger } from '../logger';
import { getFile } from '../storage';
// pdf-parse and mammoth are CJS; import via createRequire for ESM compat
import { createRequire } from 'node:module';
import type { Readable } from 'node:stream';

const require = createRequire(import.meta.url);
// eslint-disable-next-line @typescript-eslint/no-unsafe-assignment
const pdfParse = require('pdf-parse');
// eslint-disable-next-line @typescript-eslint/no-unsafe-assignment
const mammoth = require('mammoth');

export interface ParseDocJobData {
  documentId: string;
  filePath: string;
  fileName: string;
  fileMime: string;
  userId: string;
}

async function streamToBuffer(stream: Readable): Promise<Buffer> {
  const chunks: Buffer[] = [];
  for await (const chunk of stream) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk as string));
  }
  return Buffer.concat(chunks);
}

async function extractText(filePath: string, mime: string): Promise<string> {
  const stream = await getFile(filePath);
  const buf = await streamToBuffer(stream);

  if (mime === 'application/pdf' || filePath.endsWith('.pdf')) {
    // eslint-disable-next-line @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-call, @typescript-eslint/no-unsafe-member-access
    const data = await pdfParse(buf);
    // eslint-disable-next-line @typescript-eslint/no-unsafe-return, @typescript-eslint/no-unsafe-member-access
    return (data.text as string).trim();
  }

  if (
    mime === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' ||
    filePath.endsWith('.docx')
  ) {
    // eslint-disable-next-line @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-call, @typescript-eslint/no-unsafe-member-access
    const result = await mammoth.extractRawText({ buffer: buf });
    // eslint-disable-next-line @typescript-eslint/no-unsafe-return, @typescript-eslint/no-unsafe-member-access
    return (result.value as string).trim();
  }

  throw new Error(`unsupported_mime:${mime}`);
}

export const parseDocWorker = new Worker<ParseDocJobData>(
  'parse-doc',
  async (job) => {
    const { documentId, filePath, fileMime, userId } = job.data;

    await job.updateProgress(10);

    let parsedText: string;
    try {
      parsedText = await extractText(filePath, fileMime);
    } catch (err) {
      await prisma.dms.update({
        where: { id: documentId },
        data: { parseStatus: 'FAILED', updatedAt: Date.now() },
      });
      hub.emit(`user:${userId}`, 'notification:new', {
        id: `parse-fail-${documentId}`,
        title: 'Document parse failed',
        body: `Could not extract text from "${job.data.fileName}".`,
        level: 'error',
      });
      throw err;
    }

    await job.updateProgress(80);

    await prisma.dms.update({
      where: { id: documentId },
      data: { parseStatus: 'DONE', parsedText, updatedAt: Date.now() },
    });

    await job.updateProgress(100);

    hub.emit(`user:${userId}`, 'job:done', {
      jobId: job.id,
      queue: 'parse-doc',
      result: { documentId, chars: parsedText.length },
    });

    logger.info({ jobId: job.id, documentId, chars: parsedText.length }, 'parse-doc: done');
  },
  { connection: redis, concurrency: 2 },
);

parseDocWorker.on('failed', (job, err) => {
  logger.error({ err, jobId: job?.id }, 'parse-doc job failed');
});
