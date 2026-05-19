import { Worker } from 'bullmq';
import OpenAI from 'openai';
import { redis } from '../redis';
import { logger } from '../logger';
import { hub } from '../ws/hub';
import { getFile } from '../storage';
import { env } from '../env';
import type { Readable } from 'node:stream';

// Job payload shape — mirrors `WhisperJobData` declared by the web app's
// `whisper.queue.ts` producer. Kept local so the worker has no cross-app
// import into `apps/web` (the `@/` path alias does not resolve from this package).
interface WhisperJobData {
  fileKey: string;
  fileName: string;
  userId: string;
  officeId: string;
  language?: string;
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

function getFileExtension(fileName: string): string {
  return fileName.split('.').pop()?.toLowerCase() ?? 'mp3';
}

export const whisperWorker = new Worker<WhisperJobData>(
  'whisper',
  async (job) => {
    const { fileKey, fileName, userId, language = 'en' } = job.data;
    const channel = `user:${userId}`;

    if (!env.OPENAI_API_KEY) {
      const error = 'OPENAI_API_KEY not configured';
      logger.error({ jobId: job.id }, error);
      hub.emit(channel, 'job:error', {
        jobId: job.id,
        type: 'whisper',
        error,
      });
      throw new Error(error);
    }

    try {
      await job.updateProgress(10);
      logger.info({ jobId: job.id, fileKey, fileName }, 'whisper: starting');

      const openai = new OpenAI({ apiKey: env.OPENAI_API_KEY });

      // Fetch file from storage
      const stream = await getFile(fileKey);
      const buffer = await streamToBuffer(stream);
      await job.updateProgress(30);

      // Create a File object for OpenAI
      const ext = getFileExtension(fileName);
      // Copy into a fresh ArrayBuffer-backed view — a `Buffer` may be backed by
      // a `SharedArrayBuffer`, which is not a valid `BlobPart`.
      const file = new File([new Uint8Array(buffer)], fileName, { type: `audio/${ext}` });
      await job.updateProgress(40);

      // Transcribe using Whisper
      logger.info({ jobId: job.id }, 'whisper: transcribing audio');
      const transcript = await openai.audio.transcriptions.create({
        file,
        model: 'whisper-1',
        language,
      });
      await job.updateProgress(90);

      logger.info(
        { jobId: job.id, length: transcript.text.length },
        'whisper: transcription complete',
      );

      // Notify client via WebSocket
      hub.emit(channel, 'job:complete', {
        jobId: job.id,
        type: 'whisper',
        result: {
          text: transcript.text,
          fileName,
          language,
        },
      });

      await job.updateProgress(100);
    } catch (err) {
      logger.error({ err, jobId: job.id, fileKey }, 'whisper job failed');
      hub.emit(channel, 'job:error', {
        jobId: job.id,
        type: 'whisper',
        error: err instanceof Error ? err.message : 'Unknown error',
      });
      throw err;
    }
  },
  { connection: redis, concurrency: 1 },
);

whisperWorker.on('failed', (job, err) => {
  logger.error({ err, jobId: job?.id }, 'whisper job failed');
});
