// Weekly bug report digest scheduler — runs every Monday at 09:00 UTC.
import { AsyncTask, CronJob } from 'toad-scheduler';
import { logger } from '../logger';
import { runBugReportDigest } from '../jobs/bug-report-digest.job';

const task = new AsyncTask(
  'bug-report-digest',
  async () => {
    try {
      await runBugReportDigest();
    } catch (err) {
      logger.warn({ msg: 'bug-report-digest scheduler: unhandled error', err });
    }
  },
  (err) => {
    logger.warn({ msg: 'bug-report-digest scheduler: task failure', err });
  },
);

// 5-field cron, UTC. "0 9 * * 1" → 09:00 UTC every Monday.
export const bugReportDigestJob = new CronJob(
  { cronExpression: '0 9 * * 1', timezone: 'UTC' },
  task,
);
