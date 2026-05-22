// BullMQ producer for the `library-scan` queue — the async virus scan for the
// Library Direct File Upload feature. Enqueued by `confirmFileUpload` /
// `completeMultipartUpload` (LU-2) after magic-byte validation passes; consumed
// by `apps/worker/src/jobs/library-scan.job.ts`.
//
// Mirrors `dms-scan.queue.ts`: 3 attempts, exponential backoff. Owned by LU-3.

import { Queue } from 'bullmq';
import type { LibraryScanJobData } from '@ga10/shared';
import { bullmqConnection } from '../redis';

export const libraryScanQueue = new Queue<LibraryScanJobData>('library-scan', {
  connection: bullmqConnection.connection,
  defaultJobOptions: {
    attempts: 3,
    backoff: { type: 'exponential', delay: 3000 },
    timeout: 5 * 60 * 1000,
    removeOnComplete: { age: 3600 },
    removeOnFail: { age: 7 * 86400 },
  },
});
