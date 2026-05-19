// Template: BullMQ Worker job consumer
// Save to: apps/worker/src/jobs/{{name}}.job.ts

import { Worker, type Job } from 'bullmq';
import { redisConnection } from '../redis';
import { logger } from '../logger';
import { io } from '../ws/server';
import type { {{Name}}JobData, {{Name}}JobResult } from '@ga10/shared/types/jobs';

export const {{name}}Worker = new Worker<{{Name}}JobData, {{Name}}JobResult>(
  '{{name}}',
  async (job: Job<{{Name}}JobData>) => {
    const { userId } = job.data;
    logger.info({ jobId: job.id }, '{{name}} job started');
    await job.updateProgress(10);

    // TODO: do work
    const result: {{Name}}JobResult = { ok: true };

    await job.updateProgress(100);
    io.to(`user:${userId}`).emit('job:done', { jobId: job.id, queue: '{{name}}', result });
    return result;
  },
  { connection: redisConnection, concurrency: 2 }
);

{{name}}Worker.on('failed', (job, err) => {
  logger.error({ jobId: job?.id, err }, '{{name}} job failed');
  if (job) io.to(`user:${job.data.userId}`).emit('job:failed', { jobId: job.id, queue: '{{name}}', error: err.message });
});
