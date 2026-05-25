// REQ-36: per-form outbound webhook dispatch.
//
// On submit, the submit service enqueues one job per configured webhook URL.
// The worker (`apps/worker/src/jobs/form-webhook-dispatch.job.ts`) performs the
// HTTP POST with optional HMAC signing and writes the delivery result to the
// `unified_application_log` so failures are visible in the admin UI.

import { Queue } from 'bullmq';
import { bullmqConnection } from '../redis';

export interface FormWebhookJobData {
  webhookUrl: string;
  hmacSecret?: string;
  formId: string;
  formSlug: string;
  responseId: string;
  payload: Record<string, unknown>;
  /** Submitter user id, when known. */
  userId?: string | null;
}

export const formWebhookQueue = new Queue<FormWebhookJobData>('form-webhook-dispatch', {
  connection: bullmqConnection.connection,
  defaultJobOptions: {
    attempts: 5,
    backoff: { type: 'exponential', delay: 5_000 },
    removeOnComplete: { age: 3600 },
    removeOnFail: { age: 7 * 24 * 3600 },
  },
});

export async function enqueueFormWebhook(data: FormWebhookJobData): Promise<string | undefined> {
  const job = await formWebhookQueue.add('dispatch', data);
  return job.id;
}
