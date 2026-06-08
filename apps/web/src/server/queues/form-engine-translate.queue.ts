// Form Engine Translate queue — producer side (Phase 8b).
//
// Translates an already-analyzed workbench form schema into one or more target
// languages. The worker consumer lives in
// apps/worker/src/jobs/form-engine-translate.job.ts and streams progress over
// the `form-engine:translate:*` WS events.
//
// Job data/result types live in @ga10/shared so the worker can import them
// without a cross-app dependency.
import { Queue } from 'bullmq';
import { bullmqConnection } from '../redis';
import type { FormEngineTranslateJobData, FormEngineTranslateJobResult } from '@ga10/shared';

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
