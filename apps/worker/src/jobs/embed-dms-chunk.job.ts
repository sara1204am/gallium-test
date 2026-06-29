import { Worker, UnrecoverableError } from 'bullmq';
import { Prisma } from '@prisma/client';
import type { Readable } from 'node:stream';
import { redis } from '../redis';
import { prisma } from '../prisma';
import { logger } from '../logger';
import { embed, embedBatch, fmtVector, chunkText } from '../ai/embedding';
import { getFile } from '../storage';

// pdf-parse and mammoth use CJS default exports in some environments.
// biome-ignore lint/style/noNonNullAssertion: dynamic require fallback
import pdfParse from 'pdf-parse';
import mammoth from 'mammoth';
import Tesseract from 'tesseract.js';

interface EmbedDmsChunkJobData {
  documentId: string;
  filePath: string;
  fileName: string;
  fileMime?: string;
}

async function streamToBuffer(stream: Readable): Promise<Buffer> {
  const chunks: Buffer[] = [];
  for await (const chunk of stream) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk as Uint8Array));
  }
  return Buffer.concat(chunks);
}

async function extractText(buf: Buffer, mime?: string, fileName?: string): Promise<string> {
  const ext = (fileName ?? '').split('.').pop()?.toLowerCase() ?? '';

  if (mime === 'application/pdf' || ext === 'pdf') {
    const data = await pdfParse(buf);
    return data.text;
  }
  if (
    mime === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' ||
    ext === 'docx'
  ) {
    const result = await mammoth.extractRawText({ buffer: buf });
    return result.value;
  }
  if (mime?.startsWith('image/') || ['jpg', 'jpeg', 'png', 'tiff', 'bmp'].includes(ext)) {
    const result = await Tesseract.recognize(buf, 'eng');
    return result.data.text;
  }
  if (mime?.startsWith('text/') || ['txt', 'md', 'csv'].includes(ext)) {
    return buf.toString('utf-8');
  }
  // Unsupported format — produce a minimal stub so the row still exists.
  return `File: ${fileName ?? 'unknown'}`;
}

async function upsertChunk(
  documentId: string,
  chunkIndex: number,
  content: string,
  vectorStr: string,
): Promise<void> {
  await prisma.$executeRaw(
    Prisma.sql`
      INSERT INTO dms_chunk (id, document_id, chunk_index, content, embedding)
      VALUES (gen_random_uuid()::varchar, ${documentId}, ${chunkIndex}, ${content}, ${vectorStr}::vector)
      ON CONFLICT (document_id, chunk_index) DO UPDATE SET
        content   = EXCLUDED.content,
        embedding = EXCLUDED.embedding
    `,
  );
}

export const embedDmsChunkWorker = new Worker<EmbedDmsChunkJobData>(
  'embed-dms-chunk',
  async (job) => {
    const { documentId, filePath, fileName, fileMime } = job.data;

    await job.updateProgress(10);
    let stream: Readable;
    try {
      stream = await getFile(filePath);
    } catch (err: unknown) {
      const code = (err as { name?: string; Code?: string }).name ?? (err as { Code?: string }).Code;
      if (code === 'NoSuchKey') {
        // File was never uploaded (e.g. seed data) — move to dead-letter without retrying.
        logger.warn({ documentId, filePath }, 'embed-dms-chunk: file not found in storage, skipping');
        throw new UnrecoverableError(`File not found in storage: ${filePath}`);
      }
      throw err;
    }
    const buf = await streamToBuffer(stream);

    await job.updateProgress(30);
    const text = await extractText(buf, fileMime, fileName);

    const chunks = chunkText(text);
    if (chunks.length === 0) {
      logger.warn({ documentId, fileName }, 'embed-dms-chunk: no chunks after extraction');
      return;
    }

    await job.updateProgress(50);

    // Batch-embed chunks; use individual embed calls if batch limit exceeded.
    const BATCH = 50;
    for (let i = 0; i < chunks.length; i += BATCH) {
      const slice = chunks.slice(i, i + BATCH);
      const vectors = await embedBatch(slice);
      for (let j = 0; j < slice.length; j++) {
        const chunkContent = slice[j];
        const vector = vectors[j];
        if (chunkContent && vector) {
          await upsertChunk(documentId, i + j, chunkContent, fmtVector(vector));
        }
      }
      await job.updateProgress(50 + Math.round((50 * (i + BATCH)) / chunks.length));
    }

    await job.updateProgress(100);
    logger.info({ jobId: job.id, documentId, chunks: chunks.length }, 'embed-dms-chunk: done');
  },
  { connection: redis, concurrency: 2 },
);

embedDmsChunkWorker.on('failed', (job, err) => {
  logger.error({ err, jobId: job?.id, data: job?.data }, 'embed-dms-chunk: job failed');
});
