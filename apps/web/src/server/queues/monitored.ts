import type { Queue } from 'bullmq';
import { emailQueue } from './email.queue';
import { notificationQueue } from './notification.queue';
import { dmsScanQueue } from './dms-scan.queue';
import { reportGenerateQueue } from './report-generate.queue';
import { embedBeneficiaryQueue } from './embed-beneficiary.queue';
import { embedSearchQueue } from './embed-search.queue';
import { embedDmsChunkQueue } from './embed-dms-chunk.queue';
import { embedLibraryQueue } from './embed-library.queue';
import { entityAuditQueue } from './entity-audit.queue';
import { systemSettingsQueue } from './system-settings.queue';
import { dataImportValidateQueue } from './data-import-validate.queue';
import { dataImportExecuteQueue } from './data-import-execute.queue';

/**
 * Single source of truth for the queues surfaced on the `/admin/queues` board.
 *
 * Each entry reuses the producer's module-level `Queue` singleton (same
 * `bullmqConnection`), so the monitoring endpoint never constructs/closes a
 * `Queue` per request and the board can't drift from the real producers.
 *
 * Selection criterion: operational queues with a user-facing SLA (a user kicks
 * off work and waits, or an admin must triage failures). AI/embedding batch
 * workers, scheduler-internal queues and the translation-ai queue are
 * deliberately out of scope. The `embed-*` queues are kept because they back
 * user-visible search/RAG freshness. The deprecated no-op `data-import` queue
 * is intentionally NOT listed (it has no worker).
 *
 * Order here is the canonical display order; the client may re-sort to surface
 * problems first (see `sortQueuesForDisplay`).
 */
export interface MonitoredQueue {
  name: string;
  queue: Queue;
}

export const MONITORED_QUEUES: ReadonlyArray<MonitoredQueue> = [
  { name: 'email', queue: emailQueue },
  { name: 'notification', queue: notificationQueue },
  { name: 'dms-scan', queue: dmsScanQueue },
  { name: 'report-generate', queue: reportGenerateQueue },
  { name: 'embed-beneficiary', queue: embedBeneficiaryQueue },
  { name: 'embed-search', queue: embedSearchQueue },
  { name: 'embed-dms-chunk', queue: embedDmsChunkQueue },
  { name: 'embed-library', queue: embedLibraryQueue },
  { name: 'entity-audit', queue: entityAuditQueue },
  { name: 'system-settings', queue: systemSettingsQueue },
  { name: 'data-import-validate', queue: dataImportValidateQueue },
  { name: 'data-import-execute', queue: dataImportExecuteQueue },
];
