import { Queue } from 'bullmq';
import { bullmqConnection } from '../redis';

export interface BugReportPdfJobData {
  type: 'single' | 'list';
  bugReportId?: string;
  filters?: Record<string, unknown>;
  ids?: string[];
  requestedBy: string;
}

export const bugReportPdfQueue = new Queue<BugReportPdfJobData>('bug-report-pdf', {
  connection: bullmqConnection.connection,
  defaultJobOptions: {
    attempts: 1,
    removeOnComplete: { age: 3600 },
    removeOnFail: { age: 7 * 86400 },
  },
});
