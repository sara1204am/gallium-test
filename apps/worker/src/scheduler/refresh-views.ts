import { SimpleIntervalJob, Task } from 'toad-scheduler';
import { prisma } from '../prisma';
import { logger } from '../logger';

const VIEWS = [
  'mv_beneficiary_stats',
  'mv_office_load',
  'mv_report_run_stats',
] as const;

async function refreshMaterializedViews(): Promise<void> {
  for (const view of VIEWS) {
    try {
      // CONCURRENTLY allows reads during refresh; requires a unique index.
      await prisma.$executeRawUnsafe(`REFRESH MATERIALIZED VIEW CONCURRENTLY ${view}`);
      logger.info({ view }, 'refresh-views: done');
    } catch (err) {
      logger.error({ err, view }, 'refresh-views: failed');
    }
  }
}

export const refreshViewsJob = new SimpleIntervalJob(
  { minutes: 15, runImmediately: true },
  new Task('refresh-materialized-views', () => void refreshMaterializedViews()),
);
