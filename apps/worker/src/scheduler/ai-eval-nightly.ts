// Nightly AI eval runner (Tier 3 Wave 2).
// Enqueues one ai-eval job per day at 02:00 UTC.
// The job runs all EVAL_CASES defined in ai-eval.job.ts and writes
// pass/fail results to ai_eval. The CI script reads these rows to
// enforce the ≥95% pass-rate gate.
import { SimpleIntervalJob, Task } from 'toad-scheduler';
import { Queue } from 'bullmq';
import { redis } from '../redis';
import { logger } from '../logger';

const evalQueue = new Queue('ai-eval', { connection: redis });

const task = new Task('ai-eval-nightly', async () => {
  try {
    const job = await evalQueue.add('nightly', {}, {
      attempts: 1,
      removeOnComplete: { age: 7 * 86400 },
      removeOnFail: { age: 30 * 86400 },
    });
    logger.info({ jobId: job.id }, 'ai-eval-nightly: eval job enqueued');
  } catch (err) {
    logger.error({ err }, 'ai-eval-nightly: failed to enqueue job');
  }
});

// Run every 24 hours. The first run happens after the interval, not immediately.
export const aiEvalNightlyJob = new SimpleIntervalJob(
  { hours: 24, runImmediately: false },
  task,
);
