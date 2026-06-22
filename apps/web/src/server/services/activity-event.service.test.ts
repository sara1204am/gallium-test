import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as access from './beneficiary-access';

vi.mock('./beneficiary-access', () => ({ assertBeneficiaryAccess: vi.fn() }));

import { logEventService, hoursSummaryService, findSimilarService } from './activity-event.service';
import { NotFoundError } from '../http/errors';

function makeCtx(prisma: unknown) {
  return {
    requestId: 'r1',
    ip: '1',
    prisma,
    prismaReplica: null,
    redis: {} as never,
    qc: {} as never,
    logger: { info: vi.fn() } as never,
    user: { id: 'u1', email: 'a@b', roles: ['admin'], officeIds: [] },
  } as never;
}

beforeEach(() => {
  vi.mocked(access.assertBeneficiaryAccess).mockReset().mockResolvedValue({ id: 'b1' } as never);
});

describe('activity-event — log', () => {
  it('throws NotFound when activity missing/inactive', async () => {
    const prisma = {
      activity: { findFirst: vi.fn().mockResolvedValue(null) },
      activity_event: { create: vi.fn() },
      activity_event_specialist: { create: vi.fn().mockResolvedValue({}) },
      $transaction: async (fn: any) => fn({ activity_event: { create: vi.fn() }, activity_event_specialist: { create: vi.fn().mockResolvedValue({}) } }),
    };
    await expect(
      logEventService(makeCtx(prisma), 'b1', { activityId: 'a1', hours: 2, hoursKind: 'direct' }),
    ).rejects.toBeInstanceOf(NotFoundError);
  });

  it('creates an event when activity valid', async () => {
    const create = vi.fn().mockResolvedValue({ id: 'ev1' });
    const txClient = {
      activity_event: { create },
      activity_event_specialist: { create: vi.fn().mockResolvedValue({}) },
    };
    const prisma = {
      activity: { findFirst: vi.fn().mockResolvedValue({ id: 'a1' }) },
      // office-scope validation: beneficiary has no officeId → specialist check is skipped
      beneficiary: { findUnique: vi.fn().mockResolvedValue({ officeId: null }) },
      $transaction: async (fn: any) => fn(txClient),
    };
    const out = await logEventService(makeCtx(prisma), 'b1', { activityId: 'a1', hours: 2, hoursKind: 'direct' });
    expect(out).toMatchObject({ id: 'ev1' });
    expect(create).toHaveBeenCalled();
  });
});

describe('activity-event — hoursSummary', () => {
  it('sums hours by kind', async () => {
    const prisma = {
      activity_event: {
        groupBy: vi.fn().mockResolvedValue([
          { hoursKind: 'direct', _sum: { hours: 3.5 } },
          { hoursKind: 'indirect', _sum: { hours: 1.5 } },
        ]),
      },
    };
    const out = await hoursSummaryService(makeCtx(prisma), 'b1');
    expect(out).toEqual({ direct: 3.5, indirect: 1.5, total: 5 });
  });
});

describe('activity-event — specialist office scope (logEventService)', () => {
  it('rejects when a non-creator specialist is not in the beneficiary office', async () => {
    const prisma = {
      activity: { findFirst: vi.fn().mockResolvedValue({ id: 'a1' }) },
      beneficiary: { findUnique: vi.fn().mockResolvedValue({ officeId: 'o1' }) },
      user_office: {
        // The non-creator specialist 'other-user' is not in office o1
        findMany: vi.fn().mockResolvedValue([]),
      },
      $transaction: vi.fn(),
    };
    const ctx = makeCtx(prisma);
    // ctx.user.id = 'u1', specialist 'other-user' needs validation
    await expect(
      logEventService(ctx, 'b1', {
        activityId: 'a1',
        hours: 1,
        hoursKind: 'direct',
        specialistIds: ['u1', 'other-user'],
      }),
    ).rejects.toMatchObject({ code: 'specialist_not_in_office' });
  });

  it('allows when a non-creator specialist is in the beneficiary office', async () => {
    const create = vi.fn().mockResolvedValue({ id: 'ev1' });
    const txClient = {
      activity_event: { create },
      activity_event_specialist: { create: vi.fn().mockResolvedValue({}) },
    };
    const prisma = {
      activity: { findFirst: vi.fn().mockResolvedValue({ id: 'a1' }) },
      beneficiary: { findUnique: vi.fn().mockResolvedValue({ officeId: 'o1' }) },
      user_office: {
        // 'other-user' IS in office o1
        findMany: vi.fn().mockResolvedValue([{ userId: 'other-user' }]),
      },
      $transaction: vi.fn().mockImplementation(async (fn: (tx: typeof txClient) => Promise<unknown>) => fn(txClient)),
    };
    const ctx = makeCtx(prisma);
    const result = await logEventService(ctx, 'b1', {
      activityId: 'a1',
      hours: 1,
      hoursKind: 'direct',
      specialistIds: ['u1', 'other-user'],
    });
    expect(result).toMatchObject({ id: 'ev1' });
  });
});

describe('activity-event — findSimilar', () => {
  it('keeps only events within ±0.25h', async () => {
    const prisma = {
      activity_event: {
        findMany: vi.fn().mockResolvedValue([
          { id: 'x', hours: 2.1 },
          { id: 'y', hours: 3.0 },
        ]),
      },
    };
    const out = await findSimilarService(makeCtx(prisma), 'b1', 'a1', new Date('2026-06-17T10:00:00Z'), 2.0);
    expect(out.map((e: { id: string }) => e.id)).toEqual(['x']);
  });
});
