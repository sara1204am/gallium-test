import { Queue } from 'bullmq';
import { bullmqConnection } from '../redis';

export interface DmsScanJobData {
  documentId: string;
  filePath: string;
  fileName: string;
  userId: string;
}

export const dmsScanQueue = new Queue<DmsScanJobData>('dms-scan', {
  connection: bullmqConnection.connection,
  defaultJobOptions: {
    attempts: 3,
    backoff: { type: 'exponential', delay: 3000 },
    removeOnComplete: { age: 3600 },
    removeOnFail: { age: 7 * 86400 },
  },
});
