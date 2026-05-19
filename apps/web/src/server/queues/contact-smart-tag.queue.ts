import { Queue } from 'bullmq';
import { bullmqConnection } from '../redis';

export interface ContactSmartTagJobData {
  contactId: string;
}

export const contactSmartTagQueue = new Queue<ContactSmartTagJobData>(
  'contact-smart-tag',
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
