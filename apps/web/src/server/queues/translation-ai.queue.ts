/**
 * Translation Manager — BullMQ producer (Phase 2 scope).
 *
 * Phase 2 ships a single job: `post-publish-sync`. The queue name is the
 * shared `translation-ai` queue per ORCHESTRATION.md §4.5 so future Phase 3
 * AI jobs (`generate-translations`, `detect-shared`, etc.) ride the same
 * queue without a config change.
 *
 * Consumer: apps/worker/src/jobs/translation-ai.ts.
 */
import { Queue } from 'bullmq';
import { bullmqConnection } from '../redis';

export const TRANSLATION_AI_QUEUE_NAME = 'translation-ai';

export interface PostPublishSyncJobData {
  kind: 'post-publish-sync';
  versionId: string;
}

// Phase 3 will add `generate-translations`, `detect-shared`, etc. Keep the
// data type a discriminated union so the worker can dispatch by `kind`.
export type TranslationAiJobData = PostPublishSyncJobData;

export const translationAiQueue = new Queue<TranslationAiJobData>(
  TRANSLATION_AI_QUEUE_NAME,
  {
    connection: bullmqConnection.connection,
    defaultJobOptions: {
      attempts: 3,
      backoff: { type: 'exponential', delay: 3_000 },
      removeOnComplete: { age: 24 * 3600 },
      removeOnFail: { age: 7 * 24 * 3600 },
    },
  },
);

/** Enqueue the post-publish sync that writes apps/web/messages/*.json. */
export async function enqueuePostPublishSync(input: { versionId: string }) {
  return translationAiQueue.add(
    'post-publish-sync',
    { kind: 'post-publish-sync', versionId: input.versionId },
    { jobId: `post-publish-sync:${input.versionId}` }, // idempotent retries
  );
}
