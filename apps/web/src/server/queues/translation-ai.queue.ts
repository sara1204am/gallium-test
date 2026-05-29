/**
 * Translation Manager — BullMQ producer.
 *
 * Phase 2 shipped a single job: `post-publish-sync`. Phase 3 extends the same
 * `translation-ai` queue with AI jobs (`generate-translations`, `detect-shared`,
 * `apply-bulk-review`, `check-placeholders`, `check-tone`, `run-all-checks`).
 *
 * All jobs ride the same queue per ORCHESTRATION.md §4.5 so the worker only
 * has one Worker instance to manage. Dispatch happens by `job.data.kind`.
 *
 * Consumer: apps/worker/src/jobs/translation-ai.job.ts.
 */
import { Queue } from 'bullmq';
import { bullmqConnection } from '../redis';

export const TRANSLATION_AI_QUEUE_NAME = 'translation-ai';

export interface PostPublishSyncJobData {
  kind: 'post-publish-sync';
  versionId: string;
}

export interface GenerateTranslationsJobData {
  kind: 'generate-translations';
  batchId: string;
  /** Pairs to generate. */
  pairs: Array<{ keyId: string; targetLang: string }>;
  userId: string;
}

export interface DetectSharedJobData {
  kind: 'detect-shared';
  batchId: string;
  userId: string;
}

export interface ApplyBulkReviewJobData {
  kind: 'apply-bulk-review';
  batchId: string;
  approvedIds: string[];
  userId: string;
}

export interface CheckPlaceholdersJobData {
  kind: 'check-placeholders';
  batchId: string;
  userId: string;
}

export interface CheckToneJobData {
  kind: 'check-tone';
  batchId: string;
  lang: string;
  userId: string;
}

export interface RunAllChecksJobData {
  kind: 'run-all-checks';
  batchId: string;
  userId: string;
}

export interface GlossaryAiBuildJobData {
  kind: 'glossary-ai-build';
  batchId: string;
  userId: string;
}

export type TranslationAiJobData =
  | PostPublishSyncJobData
  | GenerateTranslationsJobData
  | DetectSharedJobData
  | ApplyBulkReviewJobData
  | CheckPlaceholdersJobData
  | CheckToneJobData
  | RunAllChecksJobData
  | GlossaryAiBuildJobData;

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

// ─── Producer helpers ───────────────────────────────────────────────────────

/** Enqueue the post-publish sync that writes apps/web/messages/*.json. */
export async function enqueuePostPublishSync(input: { versionId: string }) {
  return translationAiQueue.add(
    'post-publish-sync',
    { kind: 'post-publish-sync', versionId: input.versionId },
    { jobId: `post-publish-sync:${input.versionId}` }, // idempotent retries
  );
}

export async function enqueueGenerateTranslations(input: {
  batchId: string;
  pairs: Array<{ keyId: string; targetLang: string }>;
  userId: string;
}) {
  return translationAiQueue.add(
    'generate-translations',
    { kind: 'generate-translations', batchId: input.batchId, pairs: input.pairs, userId: input.userId },
    { jobId: `generate-translations:${input.batchId}` },
  );
}

export async function enqueueDetectShared(input: { batchId: string; userId: string }) {
  return translationAiQueue.add(
    'detect-shared',
    { kind: 'detect-shared', batchId: input.batchId, userId: input.userId },
    { jobId: `detect-shared:${input.batchId}` },
  );
}

export async function enqueueApplyBulkReview(input: {
  batchId: string;
  approvedIds: string[];
  userId: string;
}) {
  return translationAiQueue.add(
    'apply-bulk-review',
    {
      kind: 'apply-bulk-review',
      batchId: input.batchId,
      approvedIds: input.approvedIds,
      userId: input.userId,
    },
    { jobId: `apply-bulk-review:${input.batchId}` },
  );
}

export async function enqueueCheckPlaceholders(input: { batchId: string; userId: string }) {
  return translationAiQueue.add(
    'check-placeholders',
    { kind: 'check-placeholders', batchId: input.batchId, userId: input.userId },
    { jobId: `check-placeholders:${input.batchId}` },
  );
}

export async function enqueueCheckTone(input: { batchId: string; lang: string; userId: string }) {
  return translationAiQueue.add(
    'check-tone',
    { kind: 'check-tone', batchId: input.batchId, lang: input.lang, userId: input.userId },
    { jobId: `check-tone:${input.batchId}` },
  );
}

export async function enqueueRunAllChecks(input: { batchId: string; userId: string }) {
  return translationAiQueue.add(
    'run-all-checks',
    { kind: 'run-all-checks', batchId: input.batchId, userId: input.userId },
    { jobId: `run-all-checks:${input.batchId}` },
  );
}

export async function enqueueGlossaryAiBuild(input: { batchId: string; userId: string }) {
  return translationAiQueue.add(
    'glossary-ai-build',
    { kind: 'glossary-ai-build', batchId: input.batchId, userId: input.userId },
    { jobId: `glossary-ai-build:${input.batchId}` },
  );
}

/** Read a job by id. Used by `GET /api/translations/ai/jobs/[jobId]`. */
export async function getTranslationAiJob(jobId: string) {
  return translationAiQueue.getJob(jobId);
}
