import { Queue } from 'bullmq';
import { bullmqConnection } from '../redis';

export interface FormEnginePivotRefreshJobData {
  formDefinitionId: string;
  formSlug: string;
}

export const formEnginePivotRefreshQueue = new Queue<FormEnginePivotRefreshJobData>(
  'form-engine-pivot-refresh',
  {
    connection: bullmqConnection.connection,
    defaultJobOptions: {
      attempts: 3,
      backoff: { type: 'exponential', delay: 5000 },
      removeOnComplete: true,
      removeOnFail: { age: 7 * 86400 },
    },
  },
);
