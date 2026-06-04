// Scheduled-alert dispatcher — runs every minute by default. Gate the entire
// registration via env SCHEDULER_ALERT_SCHEDULED_ENABLED.
import { SimpleIntervalJob, Task } from 'toad-scheduler';
import { logger } from '../logger';
import { runScheduledAlerts } from '../jobs/alert-scheduled.job';

const task = new Task('alert-scheduled', () => {
  runScheduledAlerts().catch((err) => logger.warn({ err }, 'alert-scheduled: unhandled error'));
});

export const alertScheduledJob = new SimpleIntervalJob(
  { minutes: 1, runImmediately: false },
  task,
);
