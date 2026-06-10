import { Queue } from 'bullmq';
import { bullmqConnection } from '../redis';

export interface PortalDataExportJobData {
  beneficiaryId: string;
}

export const portalDataExportQueue = new Queue<PortalDataExportJobData>(
  'portal-data-export',
  {
    connection: bullmqConnection.connection,
    defaultJobOptions: {
      attempts: 2,
      backoff: { type: 'exponential', delay: 5000 },
      removeOnComplete: { age: 7 * 86400 },
      removeOnFail: { age: 30 * 86400 },
    },
  },
);
