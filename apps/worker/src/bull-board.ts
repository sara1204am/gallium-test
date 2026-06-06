import { createBullBoard } from '@bull-board/api';
import { BullMQAdapter } from '@bull-board/api/bullMQAdapter';
import { ExpressAdapter } from '@bull-board/express';
import { Queue } from 'bullmq';
import { redis } from './redis';
import { env } from './env';

const emailQueue = new Queue('email', { connection: redis });
const notificationQueue = new Queue('notification', { connection: redis });
const dmsScanQueue = new Queue('dms-scan', { connection: redis });
const reportQueue = new Queue('report', { connection: redis });
const embedBeneficiaryQueue = new Queue('embed-beneficiary', { connection: redis });
const embedDmsChunkQueue = new Queue('embed-dms-chunk', { connection: redis });
const embedLibraryQueue = new Queue('embed-library', { connection: redis });
const ocrQueue = new Queue('ocr', { connection: redis });
const whisperQueue = new Queue('whisper', { connection: redis });
const parseDocQueue = new Queue('parse-doc', { connection: redis });
const anonymizerQueue = new Queue('anonymizer', { connection: redis });
// DEPRECATED: the old `data-import` queue is split into validate + execute
// in unified-import-v2. The producer in apps/web still enqueues here for
// backward compat; the worker no longer consumes it.
const dataImportQueue = new Queue('data-import', { connection: redis });
const dataImportValidateQueue = new Queue('data-import-validate', { connection: redis });
const dataImportExecuteQueue = new Queue('data-import-execute', { connection: redis });
const reportPdfQueue = new Queue('report-pdf', { connection: redis });
const bugReportPdfQueue = new Queue('bug-report-pdf', { connection: redis });
const bugReportAnalyticsQueue = new Queue('bug-report-analytics', { connection: redis });
const formEnginePivotRefreshQueue = new Queue('form-engine-pivot-refresh', { connection: redis });
const formEngineExportQueue = new Queue('form-engine-export', { connection: redis });

const serverAdapter = new ExpressAdapter();
serverAdapter.setBasePath('/admin/queues');

createBullBoard({
  queues: [
    new BullMQAdapter(emailQueue),
    new BullMQAdapter(notificationQueue),
    new BullMQAdapter(dmsScanQueue),
    new BullMQAdapter(reportQueue),
    new BullMQAdapter(embedBeneficiaryQueue),
    new BullMQAdapter(embedDmsChunkQueue),
    new BullMQAdapter(embedLibraryQueue),
    new BullMQAdapter(ocrQueue),
    new BullMQAdapter(whisperQueue),
    new BullMQAdapter(parseDocQueue),
    new BullMQAdapter(anonymizerQueue),
    new BullMQAdapter(dataImportQueue),
    new BullMQAdapter(dataImportValidateQueue),
    new BullMQAdapter(dataImportExecuteQueue),
    new BullMQAdapter(reportPdfQueue),
    new BullMQAdapter(bugReportPdfQueue),
    new BullMQAdapter(bugReportAnalyticsQueue),
    new BullMQAdapter(formEnginePivotRefreshQueue),
    new BullMQAdapter(formEngineExportQueue),
  ],
  serverAdapter,
});

export const bullBoardRouter = serverAdapter.getRouter();

if (env.NODE_ENV === 'production') {
  // In production this endpoint should be behind a reverse-proxy auth gate.
  // The worker is never exposed directly to the internet.
}
