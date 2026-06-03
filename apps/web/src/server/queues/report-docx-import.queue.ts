import { Queue } from 'bullmq';
import { bullmqConnection } from '@/server/redis';

export interface DocxImportJobData {
  importId: string;
  sourceKey: string;
  userId: string;
}

export const reportDocxImportQueue = new Queue<DocxImportJobData>('report-docx-import', {
  connection: bullmqConnection.connection,
  defaultJobOptions: {
    attempts: 3,
    backoff: { type: 'exponential', delay: 2000 },
    removeOnComplete: { age: 24 * 3600 },
    removeOnFail: { age: 7 * 86400 },
  },
});
