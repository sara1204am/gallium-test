// PUSH-003 — push-fanout producer.
//
// Asserts enqueueAlertPush adds exactly one `fanout` job carrying the alertId +
// resolved audience, and that an empty audience enqueues nothing (no wasted job).
import { describe, expect, it, vi } from 'vitest';

vi.mock('../redis', () => ({
  bullmqConnection: { connection: {} },
  redis: {},
}));

// BullMQ Queue must not open a real Redis connection in unit tests; stub the
// class so importing the producer module is side-effect free. `add` is hoisted
// alongside the mock factory so it exists before the module-level `new Queue()`.
const { add } = vi.hoisted(() => ({ add: vi.fn().mockResolvedValue({ id: 'job-1' }) }));
vi.mock('bullmq', () => ({
  Queue: class {
    add = add;
  },
}));

import { enqueueAlertPush } from './push-fanout.queue';

describe('enqueueAlertPush (PUSH-003)', () => {
  it('enqueues a fanout job with the alertId and audience', async () => {
    add.mockClear();
    await enqueueAlertPush('alert-1', ['u1', 'u2']);
    expect(add).toHaveBeenCalledTimes(1);
    expect(add).toHaveBeenCalledWith('fanout', { alertId: 'alert-1', audience: ['u1', 'u2'] });
  });

  it('does not enqueue when the audience is empty', async () => {
    add.mockClear();
    await enqueueAlertPush('alert-1', []);
    expect(add).not.toHaveBeenCalled();
  });
});
