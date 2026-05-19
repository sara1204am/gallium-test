import { Queue } from 'bullmq';
import { bullmqConnection } from '../redis';

export interface EmailJobData {
  to: string;
  subject: string;
  text: string;
  html: string;
}

export const emailQueue = new Queue<EmailJobData>('email', {
  connection: bullmqConnection.connection,
  defaultJobOptions: {
    attempts: 3,
    backoff: { type: 'exponential', delay: 2000 },
    removeOnComplete: { age: 86400 },
    removeOnFail: { age: 7 * 86400 },
  },
});
