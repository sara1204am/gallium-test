import { Queue } from 'bullmq';
import { bullmqConnection } from '../redis';

export interface ReportJobData {
  templateId: string;
  queryKey: string;
  rawParams: Record<string, unknown>;
  format: 'html' | 'csv' | 'xlsx';
  userId: string;
}

export interface ReportJobResult {
  rows: Record<string, unknown>[];
  total: number;
  generatedAt: string;
}

export const reportQueue = new Queue<ReportJobData, ReportJobResult, string>('report', {
  connection: bullmqConnection.connection,
  defaultJobOptions: {
    attempts: 3,
    backoff: { type: 'exponential', delay: 1000 },
    removeOnComplete: { age: 3600 },
    removeOnFail: { age: 86400 },
  },
});
