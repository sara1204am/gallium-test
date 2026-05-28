import { Queue } from 'bullmq';
import type { ReportEngine, ReportOutput } from '@ga10/shared';
import { bullmqConnection } from '@/server/redis';

export interface ReportJobData {
  generatedReportId: string;
  templateId: string;
  resolvedData: Record<string, unknown[]>;
  output: ReportOutput;
  engine: ReportEngine;
  userId: string;
}

export const reportGenerateQueue = new Queue<ReportJobData>('report-generate', {
  connection: bullmqConnection.connection,
  defaultJobOptions: {
    attempts: parseInt(process.env.MAX_JOB_RETRIES ?? '3'),
    backoff: { type: 'exponential', delay: 2000 },
    removeOnComplete: { age: 24 * 3600 },
    removeOnFail: { age: 7 * 86400 },
  },
});
