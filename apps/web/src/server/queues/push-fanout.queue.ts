// PUSH-003 — push-fanout queue (producer side).
//
// Enqueues a fan-out job that delivers a Web Push notification to every user in
// an alert's resolved audience. The audience (a list of userIds) is resolved by
// the alert service at enqueue time and carried in the payload, so the worker
// consumer does not re-run audience resolution (offices/roles/all → users).
//
// NOTE ON FILE NAMING: the F7 spec sketches this as
// `push-fanout.producer.ts` + a worker `queues/push-fanout.consumer.ts`. The
// real repo names producers `*.queue.ts` (apps/web/src/server/queues) and
// consumers `*.job.ts` (apps/worker/src/jobs). We follow the established
// convention (trust the code over the doc) — see notification.queue.ts /
// notification.job.ts.
import { Queue } from 'bullmq';
import { bullmqConnection } from '../redis';

export const PUSH_FANOUT_QUEUE = 'push-fanout';

export interface PushFanoutJobData {
  /** The source alert whose title/content seed the push payload. */
  alertId: string;
  /** Pre-resolved recipient userIds (the alert's audience). */
  audience: string[];
}

export const pushFanoutQueue = new Queue<PushFanoutJobData>(PUSH_FANOUT_QUEUE, {
  connection: bullmqConnection.connection,
  defaultJobOptions: {
    attempts: 3,
    backoff: { type: 'exponential', delay: 1000 },
    removeOnComplete: { age: 3600 },
    removeOnFail: { age: 7 * 86400 },
  },
});

/** Enqueue a push fan-out for an alert to the given (already-resolved) audience. */
export async function enqueueAlertPush(alertId: string, audience: string[]): Promise<void> {
  if (audience.length === 0) return;
  await pushFanoutQueue.add('fanout', { alertId, audience } satisfies PushFanoutJobData);
}
