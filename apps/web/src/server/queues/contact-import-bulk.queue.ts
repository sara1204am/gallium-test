import { Queue } from 'bullmq';
import { bullmqConnection } from '../redis';
import type { ImportRow } from '@/lib/api/address-book';

export interface ContactImportBulkJobData {
  rows: ImportRow[];
  strategy: 'skip' | 'overwrite' | 'merge';
  officeId?: string;
  userId: string;
}

export const contactImportBulkQueue = new Queue<ContactImportBulkJobData>(
  'contact-import-bulk',
  {
    connection: bullmqConnection.connection,
    defaultJobOptions: {
      attempts: 2,
      backoff: { type: 'fixed', delay: 5000 },
      removeOnComplete: { age: 3600 },
      removeOnFail: { age: 7 * 86400 },
    },
  },
);
