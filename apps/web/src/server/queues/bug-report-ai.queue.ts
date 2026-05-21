// GA10 Bug Reporter AI — producer for the `bug-report-ai` background job.
// The submit route enqueues one job per persisted `bug_report`; the worker
// consumer (`apps/worker/src/jobs/bug-report-ai.job.ts`) computes a description
// embedding, detects duplicates via pgvector cosine similarity, and assigns a
// priority bucket.
import { Queue } from 'bullmq';
import { bullmqConnection } from '../redis';

export interface BugReportAiJobData {
  bugReportId: string;
}

export const bugReportAiQueue = new Queue<BugReportAiJobData>('bug-report-ai', {
  connection: bullmqConnection.connection,
  defaultJobOptions: {
    attempts: 2,
    backoff: { type: 'exponential', delay: 2000 },
    removeOnComplete: { age: 3600 },
    removeOnFail: { age: 7 * 86400 },
  },
});
