import { Queue } from 'bullmq';
import { bullmqConnection } from '../redis';

export interface HelpdeskJobData {
  userId: string;
  officeId?: string;
  ticket: {
    subject: string;
    description: string;
    severity: 'low' | 'medium' | 'high';
    pageUrl: string;
    userAgent: string;
    qaAnswers: Array<{ question: string; answer: string }>;
  };
  /** MinIO key for the annotated screenshot PNG, if captured. */
  screenshotKey?: string;
  /** MinIO key for the screen-recording WebM, if captured. */
  videoKey?: string;
}

export const helpdeskQueue = new Queue<HelpdeskJobData>('helpdesk', {
  connection: bullmqConnection.connection,
  defaultJobOptions: {
    attempts: 3,
    backoff: { type: 'exponential', delay: 2000 },
    removeOnComplete: { age: 7 * 86400 },
    removeOnFail: { age: 30 * 86400 },
  },
});
