import { Queue } from 'bullmq';
import { bullmqConnection } from '../redis';

// Reuses the shared ioredis connection (same pattern as apps/web/src/server/queues/*.queue.ts)
const queue = new Queue('system-settings', {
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
  await queue.add('generate-favicon-sizes', { sourceKey, userId } satisfies FaviconResizeJob);
}
