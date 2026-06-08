// PUSH-005 / PUSH-002 — push_subscription repository.
//
// `pnpm --filter @ga10/web test push` matches this file. Asserts the opt-in
// upsert clears a prior revocation + failure streak (a healed endpoint resumes
// delivery) and that the health-column helpers issue the right updates.
import { describe, expect, it, vi } from 'vitest';
import type { PrismaClient } from '@prisma/client';
import {
  findActiveSubscriptionsForUser,
  markSubscriptionFailure,
  markSubscriptionSuccess,
  revokeSubscription,
  upsertSubscription,
} from './push-subscription.repository';

describe('push-subscription repository (PUSH-005)', () => {
  it('upserts a subscription, clearing revokedAt + failureCount on re-subscribe', async () => {
    const upsert = vi.fn().mockResolvedValue({ id: 's1', endpoint: 'https://push/1' });
    const prisma = { push_subscription: { upsert } } as unknown as PrismaClient;

    const row = await upsertSubscription(prisma, {
      userId: 'u1',
      endpoint: 'https://push/1',
      p256dh: 'p',
      auth: 'a',
      userAgent: 'UA',
    });

    expect(row).toEqual({ id: 's1', endpoint: 'https://push/1' });
    const arg = upsert.mock.calls[0]?.[0] as {
      where: { endpoint: string };
      update: { revokedAt: null; failureCount: number };
    };
    expect(arg.where).toEqual({ endpoint: 'https://push/1' });
    expect(arg.update.revokedAt).toBeNull();
    expect(arg.update.failureCount).toBe(0);
  });

  it('queries only active subscriptions for a user', async () => {
    const findMany = vi.fn().mockResolvedValue([]);
    const prisma = { push_subscription: { findMany } } as unknown as PrismaClient;
    await findActiveSubscriptionsForUser(prisma, 'u1');
    expect(findMany).toHaveBeenCalledWith({
      where: { userId: 'u1', revokedAt: null },
      orderBy: { createdAt: 'desc' },
    });
  });

  it('marks success / failure / revoke with the right column updates', async () => {
    const update = vi.fn().mockResolvedValue({});
    const prisma = { push_subscription: { update } } as unknown as PrismaClient;

    await markSubscriptionSuccess(prisma, 's1');
    expect(update).toHaveBeenLastCalledWith({
      where: { id: 's1' },
      data: { lastSuccessAt: expect.any(Date), failureCount: 0 },
    });

    await markSubscriptionFailure(prisma, 's1');
    expect(update).toHaveBeenLastCalledWith({
      where: { id: 's1' },
      data: { lastFailureAt: expect.any(Date), failureCount: { increment: 1 } },
    });

    await revokeSubscription(prisma, 's1');
    expect(update).toHaveBeenLastCalledWith({
      where: { id: 's1' },
      data: { revokedAt: expect.any(Date) },
    });
  });
});
