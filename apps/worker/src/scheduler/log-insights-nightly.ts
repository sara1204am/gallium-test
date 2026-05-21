// log-insights nightly scheduler — runs daily at 03:00 UTC.
//
// toad-scheduler@3 exposes `CronJob` (5-field cron). We use it here to pin the
// run to a specific UTC hour as the spec requires (`reqs.md` 2379–2435).
// Compared to the sibling `ai-eval-nightly` which uses SimpleIntervalJob and
// drifts (every 24h since worker start), this pins to wall-clock 03:00 UTC.
import { AsyncTask, CronJob } from 'toad-scheduler';
import { logger } from '../logger';
import { runLogInsightsAnalysis } from '../jobs/log-insights.job';

const task = new AsyncTask(
  'log-insights-nightly',
  async () => {
    try {
      await runLogInsightsAnalysis();
    } catch (err) {
      logger.warn({ msg: 'log-insights scheduler: unhandled error', err });
    }
  },
  (err) => {
    logger.warn({ msg: 'log-insights scheduler: task failure', err });
  },
);

// 5-field cron, UTC. "0 3 * * *" → 03:00 UTC every day.
export const logInsightsNightlyJob = new CronJob(
  { cronExpression: '0 3 * * *', timezone: 'UTC' },
  task,
);
