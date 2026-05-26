// Form Engine Analyze queue — producer side (Phase 8b).
//
// Enqueued by POST /api/form-engine/files (after upload) and POST
// /api/form-engine/ai/analyze (re-analyze). The worker consumer lives in
// apps/worker/src/jobs/form-engine-analyze.job.ts and runs the document→schema
// AI extraction, streaming progress over the `form-engine:analyze:*` WS events.
//
// Job data/result types live in @ga10/shared so the worker can import them
// without a cross-app dependency.
import { Queue } from 'bullmq';
import { bullmqConnection } from '../redis';
import type { FormEngineAnalyzeJobData, FormEngineAnalyzeJobResult } from '@ga10/shared';

export type { FormEngineAnalyzeJobData, FormEngineAnalyzeJobResult };

export const formEngineAnalyzeQueue = new Queue<
  FormEngineAnalyzeJobData,
  FormEngineAnalyzeJobResult
>('form-engine-analyze', {
  connection: bullmqConnection.connection,
  defaultJobOptions: {
    attempts: 2,
    backoff: { type: 'exponential', delay: 5_000 },
    removeOnComplete: { age: 86_400 },
    removeOnFail: { age: 7 * 86_400 },
  },
});
