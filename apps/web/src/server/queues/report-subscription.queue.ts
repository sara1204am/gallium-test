import { Queue } from 'bullmq';
import { bullmqConnection } from '@/server/redis';

export interface ReportSubscriptionJobData {
  subscriptionId: string;
}

export const reportSubscriptionQueue = new Queue<ReportSubscriptionJobData>('report-subscription', {
  connection: bullmqConnection.connection,
  defaultJobOptions: {
    attempts: 3,
    backoff: { type: 'exponential', delay: 1000 },
    removeOnComplete: { age: 7 * 86400 },
    removeOnFail: { age: 30 * 86400 },
  },
});
