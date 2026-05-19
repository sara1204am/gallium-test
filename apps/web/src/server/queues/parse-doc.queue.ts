import { Queue } from 'bullmq';
import { bullmqConnection } from '../redis';

export interface ParseDocJobData {
  documentId: string;
  filePath: string;
  fileName: string;
  fileMime: string;
  userId: string;
}

export const parseDocQueue = new Queue<ParseDocJobData>('parse-doc', {
  connection: bullmqConnection.connection,
  defaultJobOptions: {
    attempts: 3,
    backoff: { type: 'exponential', delay: 2000 },
    removeOnComplete: { age: 3600 },
    removeOnFail: { age: 7 * 86400 },
  },
});
