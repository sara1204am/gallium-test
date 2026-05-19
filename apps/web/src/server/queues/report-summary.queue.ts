import { Queue } from 'bullmq';
import { bullmqConnection } from '../redis';

export interface ReportSummaryJobData {
  executionId: string;
  userId: string;
  /** Truncated HTML from Puppeteer — used to derive a text sample for the LLM. */
  htmlSample: string;
  language?: string;
}

export const reportSummaryQueue = new Queue<ReportSummaryJobData>('report-summary', {
  connection: bullmqConnection.connection,
  defaultJobOptions: {
    attempts: 2,
    backoff: { type: 'exponential', delay: 5000 },
    removeOnComplete: { age: 24 * 3600 },
    removeOnFail: { age: 7 * 86400 },
  },
});
