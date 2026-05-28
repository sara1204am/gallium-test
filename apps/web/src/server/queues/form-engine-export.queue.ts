import { Queue } from 'bullmq';
import { bullmqConnection } from '../redis';

export interface FormEngineExportJobData {
  jobId: string;
  formDefinitionId: string;
  formSlug: string;
  format: 'csv' | 'xlsx';
  filters?: Record<string, unknown>;
  userId: string;
}

export const formEngineExportQueue = new Queue<FormEngineExportJobData>(
  'form-engine-export',
  {
    connection: bullmqConnection.connection,
    defaultJobOptions: {
      attempts: 2,
      backoff: { type: 'exponential', delay: 5000 },
      removeOnComplete: { age: 7 * 86400 },
      removeOnFail: { age: 7 * 86400 },
    },
  },
);
