import { Queue } from 'bullmq';
import { bullmqConnection } from '@/server/redis';

export interface ReportBroadcastJobData {
  broadcastId: string;
  recipientId: string;
  templateId: string;
  resolvedData: Record<string, unknown[]>;
  delivery: Record<string, unknown>;
}

export const reportBroadcastQueue = new Queue<ReportBroadcastJobData>('report-broadcast', {
  connection: bullmqConnection.connection,
  defaultJobOptions: {
    attempts: 3,
    backoff: { type: 'exponential', delay: 2000 },
    removeOnComplete: { age: 7 * 86400 },
    removeOnFail: { age: 30 * 86400 },
  },
});
