import { Queue } from 'bullmq';
import { bullmqConnection } from '../redis';

export interface ContactEnrichJobData {
  contactId: string;
  /** Provider requested by the caller — 'hunter' | 'clearbit' | 'pdl' */
  provider: string;
}

export const contactEnrichQueue = new Queue<ContactEnrichJobData>(
  'contact-enrich',
  {
    connection: bullmqConnection.connection,
    defaultJobOptions: {
      attempts: 3,
      backoff: { type: 'exponential', delay: 3000 },
      removeOnComplete: { age: 3600 },
      removeOnFail: { age: 7 * 86400 },
    },
  },
);
