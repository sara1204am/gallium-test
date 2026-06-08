// Weekly bug report digest scheduler — runs every Monday at 09:00 UTC by
// default (override via BUG_REPORT_DIGEST_CRON). Gate the entire registration
// via env SCHEDULER_BUG_REPORT_DIGEST_ENABLED.
import { AsyncTask, CronJob } from 'toad-scheduler';
import { logger } from '../logger';
import { runBugReportDigest } from '../jobs/bug-report-digest.job';

const CRON_DEFAULT = '0 9 * * 1';

const task = new AsyncTask(
  'bug-report-digest',
  async () => {
    try {
      await runBugReportDigest();
    } catch (err) {
      logger.warn({ err }, 'bug-report-digest: unhandled error');
    }
  },
  (err) => {
    logger.warn({ err }, 'bug-report-digest: task failure');
  },
);

export const bugReportDigestJob = new CronJob(
  {
    cronExpression: process.env.BUG_REPORT_DIGEST_CRON ?? CRON_DEFAULT,
    timezone: 'UTC',
  },
  task,
);
