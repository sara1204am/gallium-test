import { Queue } from 'bullmq';
import { bullmqConnection } from '../redis';
import type { AnonymizerFieldRule } from '@ga10/shared/types/anonymizer';

export interface AnonymizerJobData {
  logId: string;
  entityType: string;
  entityId: string;
  requestedBy: string;
  /** Per-field rule assignment (spec §6). When omitted/empty, the worker falls
   *  back to the static PII map with the default per-data-type redaction. */
  fieldRules?: AnonymizerFieldRule[];
  /** Display names of the customs the user selected (preserved in the audit
   *  log even if the preset was deleted between enqueue and execution). */
  customPresetNames?: Record<string, string>;
}

export const anonymizerQueue = new Queue<AnonymizerJobData>('anonymizer', {
  connection: bullmqConnection.connection,
  defaultJobOptions: {
    attempts: 2,
    backoff: { type: 'exponential', delay: 3000 },
    removeOnComplete: { age: 7 * 86400 },
    removeOnFail: { age: 30 * 86400 },
  },
});
