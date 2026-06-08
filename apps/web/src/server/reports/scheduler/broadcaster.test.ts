/**
 * startBroadcast resilience: a recipient whose data fails to resolve must not
 * strand the whole broadcast at "running · 0 sent". The bad recipient is marked
 * failed and the broadcast still finalizes — as `failed` when no recipient was
 * delivered, `done` otherwise.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const add = vi.hoisted(() => vi.fn());
vi.mock('@/server/queues/report-broadcast.queue', () => ({ reportBroadcastQueue: { add } }));

const resolveTemplateData = vi.hoisted(() => vi.fn());
vi.mock('@/server/reports/resolve-template-data', () => ({ resolveTemplateData }));

const publish = vi.hoisted(() => vi.fn());
vi.mock('@/server/redis', () => ({ redis: { publish } }));

const db = vi.hoisted(() => ({
  bcUpdate: vi.fn(),
  bcFind: vi.fn(),
  tplFind: vi.fn(),
  recUpdate: vi.fn(),
}));
vi.mock('@/server/prisma', () => ({
  prisma: {
    broadcasting: { update: db.bcUpdate, findUniqueOrThrow: db.bcFind },
    reportTemplate: { findUnique: db.tplFind },
    broadcastRecipient: { update: db.recUpdate },
  },
}));

import { startBroadcast } from './broadcaster';

beforeEach(() => {
  vi.clearAllMocks();
  db.tplFind.mockResolvedValue({ datasources: [{ id: 'ds1', type: 'internal', queryKey: 'q' }] });
  db.recUpdate.mockResolvedValue({});
  // Each progress increment returns the (now complete) counters so isDone fires.
  db.bcUpdate.mockResolvedValue({ sentCount: 0, failedCount: 1, totalCount: 1 });
});

function broadcast(recipients: unknown[]) {
  return {
    id: 'bc1', templateId: 'tpl1', requestedBy: 'u1',
    sharedParams: {}, delivery: { channel: 'email' }, totalCount: recipients.length,
    recipients,
  };
}

describe('startBroadcast', () => {
  it('marks a recipient failed and finalizes when its data fails to resolve (no strand)', async () => {
    db.bcFind.mockResolvedValue(broadcast([{ id: 'r1', externalId: 'e1', email: null, extraParams: null }]));
    resolveTemplateData.mockRejectedValue(new Error('datasource boom'));

    await expect(startBroadcast('bc1')).resolves.toBeUndefined(); // does NOT throw

    expect(add).not.toHaveBeenCalled();                            // nothing enqueued
    expect(db.recUpdate).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ status: 'failed' }) }),
    );
    // Broadcast was finalized (status:failed — every recipient failed), not left running.
    expect(db.bcUpdate).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ status: 'failed' }) }),
    );
  });

  it('enqueues a job when the recipient resolves', async () => {
    db.bcFind.mockResolvedValue(broadcast([{ id: 'r1', externalId: 'e1', email: 'a@b.com', extraParams: null }]));
    resolveTemplateData.mockResolvedValue({ ds1: [{ x: 1 }] });

    await startBroadcast('bc1');

    expect(add).toHaveBeenCalledTimes(1);
    expect(db.recUpdate).not.toHaveBeenCalled();                   // recipient not marked failed
  });
});
