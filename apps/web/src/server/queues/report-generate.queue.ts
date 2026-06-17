import { Queue } from 'bullmq';
import type { CanvasState, ReportEngine, ReportOutput } from '@ga10/shared';
import { bullmqConnection } from '@/server/redis';

export interface ReportJobData {
  generatedReportId: string;
  templateId: string;
  resolvedData: Record<string, unknown[]>;
  output: ReportOutput;
  engine: ReportEngine;
  userId: string;
  // Render-ready canvas (formulas evaluated + system tokens resolved, P1-5). When
  // present the worker renders THIS instead of reloading the raw canvas from the
  // DB, so the backend engine honors formulas/system vars too.
  canvas?: CanvasState;
  // Signing flags resolved from the same source as `canvas` (published snapshot or
  // owner draft), so the worker signs to match the rendered version rather than a
  // since-edited draft. Omitted by non-route producers (worker falls back).
  requiresSignature?: boolean;
  signatureReason?: string | null;
  // Output-cache key (C-9) computed by the generate route. When present the
  // worker writes the cache on completion so an identical backend report (signed
  // / charts / large data) returns instantly within the TTL instead of
  // re-rendering. Mirrors the frontend engine's inline cache write.
  cacheKey?: string | null;
}

export const reportGenerateQueue = new Queue<ReportJobData>('report-generate', {
  connection: bullmqConnection.connection,
  defaultJobOptions: {
    attempts: parseInt(process.env.MAX_JOB_RETRIES ?? '3'),
    backoff: { type: 'exponential', delay: 2000 },
    removeOnComplete: { age: 24 * 3600 },
    removeOnFail: { age: 7 * 86400 },
  },
});
