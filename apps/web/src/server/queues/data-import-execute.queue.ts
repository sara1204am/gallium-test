import { Queue } from 'bullmq';
import { bullmqConnection } from '../redis';

export interface DataImportExecuteJobData {
  batchId: string;
  userId: string;
}

export const DATA_IMPORT_EXECUTE_QUEUE = 'data-import-execute';

export const dataImportExecuteQueue = new Queue<DataImportExecuteJobData>(
  DATA_IMPORT_EXECUTE_QUEUE,
  {
    connection: bullmqConnection.connection,
    defaultJobOptions: {
      attempts: 1,
      removeOnComplete: { age: 7 * 86400 },
      removeOnFail: { age: 30 * 86400 },
    },
  },
);
