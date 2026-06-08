// PUSH-002 — push.service send loop.
//
// `pnpm --filter @ga10/web test push-fanout` also matches this file (the phase's
// shared push verify). Asserts the success/410/transient-failure branches drive
// the right subscription-health updates via an injected sender + prisma mock.
import { describe, expect, it, vi } from 'vitest';
import type { PrismaClient } from '@prisma/client';
import { sendPushToUser } from './push.service';

interface Sub {
  id: string;
  endpoint: string;
  p256dh: string;
  auth: string;
}

function makePrisma(subs: Sub[]) {
  const update = vi.fn().mockResolvedValue({});
  const findMany = vi.fn().mockResolvedValue(subs);
  const prisma = {
    push_subscription: { findMany, update },
  } as unknown as PrismaClient;
  return { prisma, update, findMany };
}

const payload = { title: 'T', body: 'B', url: '/x', tag: 'tag-1' };

describe('sendPushToUser (PUSH-002)', () => {
  it('invokes the sender per active subscription and bumps lastSuccessAt on success', async () => {
    const { prisma, update, findMany } = makePrisma([
      { id: 's1', endpoint: 'https://push/1', p256dh: 'p', auth: 'a' },
    ]);
    const sender = vi.fn().mockResolvedValue(undefined);

    const res = await sendPushToUser('u1', payload, { prisma, sender });

    expect(findMany).toHaveBeenCalledWith({
      where: { userId: 'u1', revokedAt: null },
      orderBy: { createdAt: 'desc' },
    });
    expect(sender).toHaveBeenCalledTimes(1);
    expect(sender).toHaveBeenCalledWith(
      { endpoint: 'https://push/1', keys: { p256dh: 'p', auth: 'a' } },
      JSON.stringify(payload),
      { TTL: 3600 },
    );
    expect(update).toHaveBeenCalledWith({
      where: { id: 's1' },
      data: { lastSuccessAt: expect.any(Date), failureCount: 0 },
    });
    expect(res).toEqual({ sent: 1, failed: 0, revoked: 0 });
  });

  it('revokes the subscription when the endpoint returns 410 Gone', async () => {
    const { prisma, update } = makePrisma([
      { id: 's1', endpoint: 'https://push/1', p256dh: 'p', auth: 'a' },
    ]);
    const sender = vi.fn().mockRejectedValue(Object.assign(new Error('gone'), { statusCode: 410 }));

    const res = await sendPushToUser('u1', payload, { prisma, sender });

    expect(update).toHaveBeenCalledWith({
      where: { id: 's1' },
      data: { revokedAt: expect.any(Date) },
    });
    expect(res).toEqual({ sent: 0, failed: 0, revoked: 1 });
  });

  it('records a transient failure (no revoke) for non-410 errors', async () => {
    const { prisma, update } = makePrisma([
      { id: 's1', endpoint: 'https://push/1', p256dh: 'p', auth: 'a' },
    ]);
    const sender = vi.fn().mockRejectedValue(Object.assign(new Error('boom'), { statusCode: 500 }));

    const res = await sendPushToUser('u1', payload, { prisma, sender });

    expect(update).toHaveBeenCalledWith({
      where: { id: 's1' },
      data: { lastFailureAt: expect.any(Date), failureCount: { increment: 1 } },
    });
    expect(res).toEqual({ sent: 0, failed: 1, revoked: 0 });
  });

  it('continues sending to remaining endpoints after one fails', async () => {
    const { prisma } = makePrisma([
      { id: 's1', endpoint: 'https://push/1', p256dh: 'p', auth: 'a' },
      { id: 's2', endpoint: 'https://push/2', p256dh: 'p', auth: 'a' },
    ]);
    const sender = vi
      .fn()
      .mockRejectedValueOnce(Object.assign(new Error('gone'), { statusCode: 410 }))
      .mockResolvedValueOnce(undefined);

    const res = await sendPushToUser('u1', payload, { prisma, sender });

    expect(sender).toHaveBeenCalledTimes(2);
    expect(res).toEqual({ sent: 1, failed: 0, revoked: 1 });
  });
});
