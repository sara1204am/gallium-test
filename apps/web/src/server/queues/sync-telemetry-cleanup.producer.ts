// TELE-001 — sync telemetry retention producer.
//
// Enqueues a daily cleanup job that purges `sync_telemetry_event` rows older
// than the retention window (30 days). The actual deletion runs in the worker
// consumer (apps/worker); this producer only owns the queue + scheduling so the
// web app can register the repeatable job at boot and trigger an ad-hoc purge.
//
// The retention threshold is expressed in days and passed in the job payload so
// the consumer does not need to hard-code policy. Default 30d per spec
// (04-DATA-MODELS §4.3 / 17-ORCHESTRATION retention rule).
import { Queue } from 'bullmq';
import { bullmqConnection } from '../redis';

export const SYNC_TELEMETRY_CLEANUP_QUEUE = 'sync-telemetry-cleanup';
export const SYNC_TELEMETRY_RETENTION_DAYS = 30;

export interface SyncTelemetryCleanupJob {
  /** Rows with `occurredAt` older than now - retentionDays are deleted. */
  retentionDays: number;
}

const queue = new Queue(SYNC_TELEMETRY_CLEANUP_QUEUE, {
  connection: bullmqConnection.connection,
  defaultJobOptions: {
    attempts: 3,
    backoff: { type: 'exponential', delay: 5000 },
    removeOnComplete: { count: 50 },
    removeOnFail: { count: 50 },
  },
});

/**
 * Register the daily repeatable cleanup. Idempotent: BullMQ de-duplicates
 * repeatable jobs by their `jobId`, so calling this on every web-app boot is
 * safe. Runs at 03:15 UTC daily.
 */
export async function scheduleSyncTelemetryCleanup(
  retentionDays: number = SYNC_TELEMETRY_RETENTION_DAYS,
): Promise<void> {
  await queue.add(
    'purge-old-telemetry',
    { retentionDays } satisfies SyncTelemetryCleanupJob,
    {
      repeat: { pattern: '15 3 * * *' },
      jobId: 'sync-telemetry-cleanup-daily',
    },
  );
}

/** Trigger an immediate one-off purge (used by tests / manual smoke). */
export async function enqueueSyncTelemetryCleanupNow(
  retentionDays: number = SYNC_TELEMETRY_RETENTION_DAYS,
): Promise<void> {
  await queue.add('purge-old-telemetry', { retentionDays } satisfies SyncTelemetryCleanupJob);
}
