import { Queue } from 'bullmq';
import { bullmqConnection } from '../redis';

export interface BugReportAnalyticsJobData {
  dateFrom?: string;
  dateTo?: string;
  requestedBy: string;
}

export const bugReportAnalyticsQueue = new Queue<BugReportAnalyticsJobData>(
  'bug-report-analytics',
  {
    connection: bullmqConnection.connection,
    defaultJobOptions: {
      attempts: 1,
      removeOnComplete: { age: 3600 },
      removeOnFail: { age: 7 * 86400 },
    },
  },
);
