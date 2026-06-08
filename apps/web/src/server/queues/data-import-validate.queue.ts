import { Queue } from 'bullmq';
import { bullmqConnection } from '../redis';

export interface DataImportValidateJobData {
  batchId: string;
  userId: string;
}

export const DATA_IMPORT_VALIDATE_QUEUE = 'data-import-validate';

export const dataImportValidateQueue = new Queue<DataImportValidateJobData>(
  DATA_IMPORT_VALIDATE_QUEUE,
  {
    connection: bullmqConnection.connection,
    defaultJobOptions: {
      attempts: 1,
      removeOnComplete: { age: 7 * 86400 },
      removeOnFail: { age: 30 * 86400 },
    },
  },
);
