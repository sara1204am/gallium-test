import { Worker } from 'bullmq';
import { redis } from '../redis';
import { prisma } from '../prisma';
import { logger } from '../logger';
import { runQuery } from '../reports/runner';

interface ReportJobData {
  templateId: string;
  queryKey: string;
  rawParams: Record<string, unknown>;
  format: 'html' | 'csv' | 'xlsx';
  userId: string;
}

interface ReportJobResult {
  rows: Record<string, unknown>[];
  total: number;
  generatedAt: string;
}

export const reportRenderWorker = new Worker<ReportJobData, ReportJobResult>(
  'report',
  async (job) => {
    const { queryKey, rawParams } = job.data;
    await job.updateProgress(10);
    const raw = await runQuery(prisma, queryKey, rawParams) as ReportJobResult;
    await job.updateProgress(100);
    logger.info({ jobId: job.id, queryKey, rows: raw.rows.length }, 'report-render: done');
    return raw;
  },
  { connection: redis, concurrency: 2 },
);

reportRenderWorker.on('failed', (job, err) => {
  logger.error({ err, jobId: job?.id }, 'report-render job failed');
});
