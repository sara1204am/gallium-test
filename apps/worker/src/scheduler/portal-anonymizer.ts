import { SimpleIntervalJob, Task } from 'toad-scheduler';
import { portalAccountAnonymizerWorker } from '../jobs/portal-account-anonymizer.job';
import { logger } from '../logger';
import { Queue } from 'bullmq';
import { redis } from '../redis';

// Producer — enqueues one sweep job per run.
const portalAnonymizerQueue = new Queue('portal-anonymizer', { connection: redis });

async function enqueueAnonymizerSweep(): Promise<void> {
  try {
    await portalAnonymizerQueue.add('sweep', {});
    logger.info('portal-anonymizer: sweep job enqueued');
  } catch (err) {
    logger.error({ err }, 'portal-anonymizer: failed to enqueue sweep job');
  }
}

// Keep a reference so `index.ts` can close the worker at shutdown.
export { portalAccountAnonymizerWorker };

export const portalAnonymizerSchedulerJob = new SimpleIntervalJob(
  { hours: 24, runImmediately: false },
  new Task('portal-anonymizer', () => void enqueueAnonymizerSweep()),
);
