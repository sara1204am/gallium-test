import { Queue } from 'bullmq';
import { bullmqConnection } from '../redis';

export interface ContactFollowupScoreJobData {
  contactId: string;
}

export const contactFollowupScoreQueue = new Queue<ContactFollowupScoreJobData>(
  'contact-followup-score',
  {
    connection: bullmqConnection.connection,
    defaultJobOptions: {
      attempts: 3,
      backoff: { type: 'exponential', delay: 2000 },
      removeOnComplete: { age: 3600 },
      removeOnFail: { age: 7 * 86400 },
    },
  },
);
