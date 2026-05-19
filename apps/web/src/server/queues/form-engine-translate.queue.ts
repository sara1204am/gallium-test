// Form Engine Translate queue — producer side.
// Job data/result types live in @ga10/shared so the worker can import them
// without a cross-app dependency.
// The worker consumer lives in apps/worker/src/jobs/form-engine-translate.job.ts.
import { Queue } from 'bullmq';
import { bullmqConnection } from '../redis';
import type { FormEngineTranslateJobData, FormEngineTranslateJobResult } from '@ga10/shared/types/jobs';

export type { FormEngineTranslateJobData, FormEngineTranslateJobResult };

export const formEngineTranslateQueue = new Queue<
  FormEngineTranslateJobData,
  FormEngineTranslateJobResult
>('form-engine-translate', {
  connection: bullmqConnection.connection,
  defaultJobOptions: {
    attempts: 3,
    backoff: { type: 'exponential', delay: 3_000 },
    removeOnComplete: { age: 86_400 },
    removeOnFail: { age: 7 * 86_400 },
  },
});
