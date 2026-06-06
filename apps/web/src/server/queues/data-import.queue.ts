import { Queue } from 'bullmq';
import { bullmqConnection } from '../redis';

// DEPRECATED as of unified-import-v2.
//
// The single `data-import` queue has been split into two stages:
//
//   1. `data-import-validate`  — re-validates rows and flips validationStatus.
//   2. `data-import-execute`   — applies the batch against the target model.
//
// This file is kept for backward compatibility with the legacy confirm route
// (apps/web/src/app/api/admin/import/[batchId]/confirm/route.ts). New code
// should enqueue the two new queues in `apps/worker/src/jobs/*.job.ts`
// instead. The worker side has already dropped the `data-import` consumer —
// this queue currently has no listener and any jobs enqueued here will
// sit in Redis until manually removed.
export interface DataImportJobData {
  batchId: string;
  userId: string;
}

export const dataImportQueue = new Queue<DataImportJobData>('data-import', {
  connection: bullmqConnection.connection,
  defaultJobOptions: {
    attempts: 1,
    removeOnComplete: { age: 7 * 86400 },
    removeOnFail: { age: 30 * 86400 },
  },
});
