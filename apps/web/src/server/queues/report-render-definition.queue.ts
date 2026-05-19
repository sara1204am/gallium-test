// Producer for the report-render-definition BullMQ queue.
// The worker (apps/worker/src/jobs/report-render-definition.job.ts) picks up
// jobs from this queue, renders the ReportCanvas via Puppeteer, and stores
// the PDF in MinIO.
//
// Enqueued by POST /api/reports/pdf when `kind === 'definition'` is detected.
import { Queue } from 'bullmq';
import { bullmqConnection } from '../redis';
import type { ReportCanvas } from '@ga10/shared';

export interface ReportRenderDefinitionJobData {
  /** The `report_definition.id` being rendered. */
  definitionId: string;
  /** Snapshot of the canvas at the time the job was queued. */
  canvas: ReportCanvas;
  /** Raw query params for every data source in the canvas. */
  dataSourceParams: Record<string, Record<string, unknown>>;
  /** The authenticated user who triggered the PDF. */
  userId: string;
  /** Execution row id pre-created by the route handler. */
  executionId: string;
}

export interface ReportRenderDefinitionJobResult {
  storageKey: string;
  executionId: string;
}

export const reportRenderDefinitionQueue = new Queue<
  ReportRenderDefinitionJobData,
  ReportRenderDefinitionJobResult
>('report-render-definition', {
  connection: bullmqConnection.connection,
  defaultJobOptions: {
    attempts: 2,
    backoff: { type: 'exponential', delay: 5_000 },
    removeOnComplete: { age: 24 * 3_600 },
    removeOnFail: { age: 7 * 86_400 },
  },
});
