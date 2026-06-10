import { SimpleIntervalJob, Task } from 'toad-scheduler';
import { runPortalFormDueNotify } from '../jobs/portal-form-due-notify.job';
import { logger } from '../logger';

async function runWithErrorBoundary(): Promise<void> {
  try {
    await runPortalFormDueNotify();
  } catch (err) {
    logger.error({ err }, 'portal-form-due-notify: unhandled error in scheduler task');
  }
}

export const portalFormDueNotifyJob = new SimpleIntervalJob(
  { hours: 6, runImmediately: false },
  new Task('portal-form-due-notify', () => void runWithErrorBoundary()),
);
