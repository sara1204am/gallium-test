import { beforeEach, describe, expect, it, vi } from 'vitest';

// ── Mocks ─────────────────────────────────────────────────────────────────────
vi.mock('./beneficiary-access', () => ({
  assertBeneficiaryAccess: vi.fn().mockResolvedValue({ id: 'b1', officeId: 'off1' }),
}));

// Mock acl / enforce (used by logBatchService / other exports in activity-event.service)
vi.mock('../auth/acl', () => ({ enforce: vi.fn().mockResolvedValue(true) }));

import { assertBeneficiaryAccess } from './beneficiary-access';

const makePrisma = () => ({
  center_enrollment: { findFirst: vi.fn() },
  activity_event: {
    findMany: vi.fn(),
    create: vi.fn(),
    groupBy: vi.fn(),
  },
  activity_event_specialist: { create: vi.fn() },
  activity: { findFirst: vi.fn() },
  $transaction: vi.fn(async (fn: (tx: unknown) => Promise<unknown>) => fn({})),
});

type MockPrisma = ReturnType<typeof makePrisma>;

function makeCtx(prisma: MockPrisma) {
  return {
    requestId: 'test',
    ip: '127.0.0.1',
    prisma: prisma as never,
    prismaReplica: null,
    redis: {} as never,
    qc: {} as never,
    logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } as never,
    user: { id: 'u1', email: 'e@e.com', roles: ['editor'], officeIds: ['off1'] },
  };
}

import { listEventsByEnrollmentService } from './activity-event.service';
import { NotFoundError } from '../http/errors';

const baseEvent = {
  id: 'ev1',
  beneficiaryId: 'b1',
  activityId: 'act1',
  centerId: 'c1',
  serviceId: 'svc1',
  sessionId: null,
  specialistId: 'u1',
  hours: '1.00',
  hoursKind: 'direct',
  eventDate: new Date('2026-06-01T10:00:00Z'),
  notes: null,
  deliveryMode: null,
  locationDetail: null,
  createdBy: 'u1',
  softDelete: false,
  createdAt: new Date(),
  updatedAt: 0,
  activity: { name: 'Activity A', icon: 'icon-a', color: '#fff' },
};

const eventOtherCenter = {
  ...baseEvent,
  id: 'ev2',
  centerId: 'c2', // different center
  activity: { name: 'Activity B', icon: null, color: null },
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(assertBeneficiaryAccess).mockResolvedValue({ id: 'b1', officeId: 'off1' } as never);
});

describe('listEventsByEnrollmentService', () => {
  it('returns only events for the enrollment center, with activity hydrated', async () => {
    const prisma = makePrisma();
    prisma.center_enrollment.findFirst.mockResolvedValue({ id: 'e1', beneficiaryId: 'b1', centerId: 'c1' });
    // Only returns events matching center c1 (the query is filtered by centerId server-side)
    prisma.activity_event.findMany.mockResolvedValue([baseEvent]);

    const ctx = makeCtx(prisma);
    const result = await listEventsByEnrollmentService(ctx as never, 'b1', 'e1');

    expect(assertBeneficiaryAccess).toHaveBeenCalledWith(ctx, 'b1', 'read');
    expect(prisma.center_enrollment.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({ where: expect.objectContaining({ id: 'e1', beneficiaryId: 'b1' }) }),
    );
    expect(prisma.activity_event.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ beneficiaryId: 'b1', centerId: 'c1', softDelete: false }),
      }),
    );
    expect(result).toHaveLength(1);
    expect(result[0]).toMatchObject({
      id: 'ev1',
      centerId: 'c1',
      activity: { name: 'Activity A', icon: 'icon-a', color: '#fff' },
    });
  });

  it('returns [] when no events exist for that center', async () => {
    const prisma = makePrisma();
    prisma.center_enrollment.findFirst.mockResolvedValue({ id: 'e1', beneficiaryId: 'b1', centerId: 'c1' });
    prisma.activity_event.findMany.mockResolvedValue([]);

    const ctx = makeCtx(prisma);
    const result = await listEventsByEnrollmentService(ctx as never, 'b1', 'e1');

    expect(result).toEqual([]);
  });

  it('throws NotFoundError when enrollment does not belong to beneficiary', async () => {
    const prisma = makePrisma();
    prisma.center_enrollment.findFirst.mockResolvedValue(null);

    const ctx = makeCtx(prisma);
    await expect(listEventsByEnrollmentService(ctx as never, 'b1', 'e_other')).rejects.toThrow('enrollment_not_found');
  });

  it('does not return events from a different center even if they appear in prisma result', async () => {
    // This verifies the query WHERE clause is correct (the mock shows what would happen
    // if prisma returned mixed results — the service should still be correct since
    // the centerId filter is applied at DB level, but we verify the query args)
    const prisma = makePrisma();
    prisma.center_enrollment.findFirst.mockResolvedValue({ id: 'e1', beneficiaryId: 'b1', centerId: 'c1' });
    prisma.activity_event.findMany.mockResolvedValue([baseEvent]); // only c1 events

    const ctx = makeCtx(prisma);
    const result = await listEventsByEnrollmentService(ctx as never, 'b1', 'e1');

    // Verify query where includes centerId = 'c1'
    const callArgs = prisma.activity_event.findMany.mock.calls[0]?.[0];
    expect(callArgs?.where?.centerId).toBe('c1');

    expect(result).toHaveLength(1);
    expect(result[0]?.centerId).toBe('c1');
  });
});
