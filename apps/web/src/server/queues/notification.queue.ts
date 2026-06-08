import { Queue } from 'bullmq';
import { bullmqConnection } from '../redis';

export interface NotificationJobData {
  userId: string;
  title: string;
  body: string;
  type?: number;
  /** Alert priority 1-3, forwarded to the notification:new WS event for toasts. */
  priority?: number;
  link?: string;
}

export const notificationQueue = new Queue<NotificationJobData>('notification', {
  connection: bullmqConnection.connection,
  defaultJobOptions: {
    attempts: 2,
    backoff: { type: 'fixed', delay: 1000 },
    removeOnComplete: { age: 3600 },
    removeOnFail: { age: 86400 },
  },
});
