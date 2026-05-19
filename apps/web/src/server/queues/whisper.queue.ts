import { Queue } from 'bullmq';
import { bullmqConnection } from '../redis';

export interface WhisperJobData {
  fileKey: string;
  fileName: string;
  userId: string;
  officeId: string;
  language?: string;
}

export const whisperQueue = new Queue<WhisperJobData>('whisper', {
  connection: bullmqConnection.connection,
  defaultJobOptions: {
    attempts: 3,
    backoff: { type: 'exponential', delay: 2000 },
    removeOnComplete: { age: 86400 },
    removeOnFail: { age: 7 * 86400 },
  },
});
