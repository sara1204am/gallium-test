import { SimpleIntervalJob, Task } from 'toad-scheduler';
import { prisma } from '../prisma';
import { logger } from '../logger';

const VIEW_NAME_REGEX = /^[a-z0-9_]{1,60}$/;
const STALE_THRESHOLD_MS = 5 * 60 * 1000;

async function sweepStalePivotViews(): Promise<void> {
  const staleThreshold = new Date(Date.now() - STALE_THRESHOLD_MS);

  const staleViews = await prisma.form_pivot_meta.findMany({
    where: {
      OR: [
        { refreshStatus: 'pending' },
        { refreshStatus: 'failed', lastRefreshedAt: { lt: staleThreshold } },
      ],
    },
  });

  for (const view of staleViews) {
    if (!VIEW_NAME_REGEX.test(view.viewName)) {
      logger.warn({ viewName: view.viewName }, 'pivot sweep: invalid view name, skipping');
      continue;
    }
    try {
      await prisma.$executeRawUnsafe(
        `REFRESH MATERIALIZED VIEW CONCURRENTLY "${view.viewName}"`,
      );
      await prisma.form_pivot_meta.update({
        where: { id: view.id },
        data: { refreshStatus: 'ok', lastRefreshedAt: new Date(), refreshError: null },
      });
      logger.info({ viewName: view.viewName }, 'pivot sweep: refreshed');
    } catch (err) {
      logger.error({ err, viewName: view.viewName }, 'pivot sweep: failed');
    }
  }
}

export const pivotSweepJob = new SimpleIntervalJob(
  { minutes: 5, runImmediately: false },
  new Task('pivot-sweep', () => void sweepStalePivotViews()),
);
