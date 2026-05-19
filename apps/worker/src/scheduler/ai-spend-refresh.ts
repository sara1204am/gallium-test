// Nightly refresh of ai_spend_monthly materialized view (COST_BUDGETS.md §Tier 2).
// CONCURRENTLY avoids an exclusive lock; requires the unique index on (office_id, month).
import { SimpleIntervalJob, Task } from 'toad-scheduler';
import { prisma } from '../prisma';
import { logger } from '../logger';

const task = new Task('ai-spend-refresh', async () => {
  const t0 = Date.now();
  try {
    await prisma.$executeRawUnsafe(
      'REFRESH MATERIALIZED VIEW CONCURRENTLY ai_spend_monthly',
    );
    logger.info({ durationMs: Date.now() - t0 }, 'ai-spend-refresh: done');
  } catch (err) {
    logger.error({ err }, 'ai-spend-refresh: failed');
  }
});

export const aiSpendRefreshJob = new SimpleIntervalJob(
  { hours: 24, runImmediately: false },
  task,
);
