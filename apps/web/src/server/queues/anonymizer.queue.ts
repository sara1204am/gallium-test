import { Queue } from 'bullmq';
import { bullmqConnection } from '../redis';

export interface AnonymizerJobData {
  logId: string;
  entityType: string;
  entityId: string;
  requestedBy: string;
  /** Field NAMES the user selected to redact (never values). Empty/absent → worker detects. */
  fields?: string[];
}

export const anonymizerQueue = new Queue<AnonymizerJobData>('anonymizer', {
  connection: bullmqConnection.connection,
  defaultJobOptions: {
    attempts: 2,
    backoff: { type: 'exponential', delay: 3000 },
    removeOnComplete: { age: 7 * 86400 },
    removeOnFail: { age: 30 * 86400 },
  },
});
