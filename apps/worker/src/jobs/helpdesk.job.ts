import { Worker } from 'bullmq';
import { redis } from '../redis';
import { hub } from '../ws/hub';
import { logger } from '../logger';
import { env } from '../env';
import { getFile } from '../storage';
import { createHelpdeskAdapter } from '../adapters/helpdesk';

interface HelpdeskJobData {
  userId: string;
  officeId?: string;
  ticket: {
    subject: string;
    description: string;
    severity: 'low' | 'medium' | 'high';
    pageUrl: string;
    userAgent: string;
    qaAnswers: Array<{ question: string; answer: string }>;
  };
  screenshotKey?: string;
  videoKey?: string;
}

async function streamToBuffer(stream: NodeJS.ReadableStream): Promise<Buffer> {
  const chunks: Buffer[] = [];
  for await (const chunk of stream) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk as string));
  }
  return Buffer.concat(chunks);
}

export const helpdeskWorker = new Worker<HelpdeskJobData>(
  'helpdesk',
  async (job) => {
    const { userId, ticket, screenshotKey, videoKey } = job.data;
    const channel = `user:${userId}`;

    await job.updateProgress(10);

    // Build attachments array from MinIO keys
    const attachments: Array<{ name: string; buffer: Buffer; mime: string }> = [];

    if (screenshotKey) {
      try {
        const stream = await getFile(screenshotKey);
        const buffer = await streamToBuffer(stream);
        attachments.push({ name: 'screenshot.png', buffer, mime: 'image/png' });
        await job.updateProgress(30);
      } catch (err) {
        logger.warn({ err, screenshotKey }, 'helpdesk: failed to fetch screenshot from MinIO, skipping');
      }
    }

    if (videoKey) {
      try {
        const stream = await getFile(videoKey);
        const buffer = await streamToBuffer(stream);
        attachments.push({ name: 'recording.webm', buffer, mime: 'video/webm' });
        await job.updateProgress(50);
      } catch (err) {
        logger.warn({ err, videoKey }, 'helpdesk: failed to fetch video from MinIO, skipping');
      }
    }

    await job.updateProgress(60);

    const adapter = createHelpdeskAdapter(env);
    const result = await adapter.submit({ ...ticket, attachments });

    await job.updateProgress(100);

    hub.emit(channel, 'job:done', {
      jobId: job.id,
      queue: 'helpdesk',
      result: { externalId: result.externalId, url: result.url },
    });

    logger.info(
      { jobId: job.id, userId, provider: env.HELPDESK_PROVIDER, externalId: result.externalId },
      'helpdesk: ticket submitted',
    );

    return result;
  },
  {
    connection: redis,
    concurrency: 3,
    // BullMQ honours the queue-level attempts + backoff settings.
    // 3 attempts with exponential backoff starting at 2s (set in queue defaultJobOptions).
  },
);

helpdeskWorker.on('failed', (job, err) => {
  const attemptsMade = job?.attemptsMade ?? 0;
  const maxAttempts = job?.opts?.attempts ?? 3;
  logger.error({ err, jobId: job?.id, attemptsMade, maxAttempts }, 'helpdesk job failed');

  // Notify user only on final failure (all retries exhausted)
  if (job && attemptsMade >= maxAttempts) {
    hub.emit(`user:${(job.data as HelpdeskJobData).userId}`, 'job:failed', {
      jobId: job.id,
      queue: 'helpdesk',
      error: err instanceof Error ? err.message : 'Unknown error',
    });
  }
});
