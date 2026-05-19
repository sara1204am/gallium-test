// Standalone-form alert queue.
// Triggered post-submit; the worker runs the AI routing prompt (P39),
// creates an `alert` row targeting the chosen role, and emits a WS event
// to any connected staff in that role.
import { Queue } from 'bullmq';
import { bullmqConnection } from '../redis';

export interface StandaloneAlertJobData {
  responseId: string;
  formStandaloneId: string;
  /** Stripped of PII by the service before enqueuing. */
  values: Record<string, unknown>;
}

export const standaloneAlertQueue = new Queue<StandaloneAlertJobData>('standalone-alert', {
  connection: bullmqConnection.connection,
  defaultJobOptions: {
    attempts: 3,
    backoff: { type: 'exponential', delay: 5000 },
    removeOnComplete: { age: 3600 },
    removeOnFail: { age: 7 * 86400 },
  },
});
