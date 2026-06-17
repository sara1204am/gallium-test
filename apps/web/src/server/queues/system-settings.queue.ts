import { Queue } from 'bullmq';
import { bullmqConnection } from '../redis';

export const systemSettingsQueue = new Queue('system-settings', {
  connection: bullmqConnection.connection,
  defaultJobOptions: {
    attempts: 3,
    backoff: { type: 'exponential', delay: 5000 },
    removeOnComplete: { count: 100 },
    removeOnFail: { count: 100 },
  },
});

export interface FaviconResizeJob {
  sourceKey: string;
  userId: string;
}

export async function enqueueFaviconResize(sourceKey: string, userId: string): Promise<void> {
  await systemSettingsQueue.add(
    'generate-favicon-sizes',
    { sourceKey, userId } satisfies FaviconResizeJob,
  );
}
