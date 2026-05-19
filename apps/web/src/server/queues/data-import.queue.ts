import { Queue } from 'bullmq';
import { bullmqConnection } from '../redis';

export interface DataImportJobData {
  batchId: string;
  userId: string;
}

export const dataImportQueue = new Queue<DataImportJobData>('data-import', {
  connection: bullmqConnection.connection,
  defaultJobOptions: {
    attempts: 1,
    removeOnComplete: { age: 7 * 86400 },
    removeOnFail: { age: 30 * 86400 },
  },
});
