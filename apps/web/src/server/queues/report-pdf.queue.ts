import { Queue } from 'bullmq';
import { bullmqConnection } from '../redis';

export interface ReportPdfJobData {
  executionId: string;
  userId: string;
  html: string;
}

export const reportPdfQueue = new Queue<ReportPdfJobData>('report-pdf', {
  connection: bullmqConnection.connection,
  defaultJobOptions: {
    attempts: 2,
    backoff: { type: 'exponential', delay: 5000 },
    removeOnComplete: { age: 24 * 3600 },
    removeOnFail: { age: 7 * 86400 },
  },
});
