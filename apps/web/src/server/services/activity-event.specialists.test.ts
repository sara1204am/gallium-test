import { describe, it, expect, vi, beforeEach } from 'vitest';
import { logEventService, logBatchService } from './activity-event.service';

vi.mock('./beneficiary-access', () => ({ assertBeneficiaryAccess: vi.fn().mockResolvedValue(undefined) }));
vi.mock('../auth/acl', () => ({ enforce: vi.fn().mockResolvedValue(true) }));

const created: any[] = [];
const txClient = {
  activity_event: { create: vi.fn().mockResolvedValue({ id: 'ev1' }) },
  activity_event_specialist: {
    create: vi.fn((args: any) => { created.push(args.data); return Promise.resolve(args.data); }),
    createMany: vi.fn().mockResolvedValue({ count: 1 }),
  },
};

// user_office mock — controlled per test
const mockUserOfficeFindMany = vi.fn();

function makeCtx(overrides?: { officeId?: string | null }) {
  const officeId = overrides?.officeId !== undefined ? overrides.officeId : null;
  return {
    user: { id: 'u1', roles: ['admin'] },
    prisma: {
      activity: { findFirst: vi.fn().mockResolvedValue({ id: 'a1' }) },
      beneficiary: {
        findUnique: vi.fn().mockResolvedValue({ officeId }),
        findMany: vi.fn().mockResolvedValue([{ id: 'b1', officeId }, { id: 'b2', officeId }]),
      },
      user_office: { findMany: mockUserOfficeFindMany },
      $transaction: async (fn: any) => fn(txClient),
    },
  } as any;
}

describe('logEventService — multi-specialist', () => {
  beforeEach(() => {
    created.length = 0;
    vi.clearAllMocks();
    txClient.activity_event.create.mockResolvedValue({ id: 'ev1' });
    txClient.activity_event_specialist.create.mockImplementation((args: any) => {
      created.push(args.data);
      return Promise.resolve(args.data);
    });
    txClient.activity_event_specialist.createMany.mockResolvedValue({ count: 1 });
    // default: all specialists in office
    mockUserOfficeFindMany.mockResolvedValue([{ userId: 'u2' }]);
  });

  it('creates one junction row per specialist with exactly one creator', async () => {
    await logEventService(makeCtx(), 'b1', { activityId: 'a1', hours: 1, hoursKind: 'direct', specialistIds: ['u1', 'u2'] } as any);
    expect(created).toHaveLength(2);
    expect(created.filter((r) => r.isCreator)).toHaveLength(1);
    expect(created.find((r) => r.isCreator).userId).toBe('u1');
  });
});

describe('logEventService — specialist office validation', () => {
  beforeEach(() => {
    created.length = 0;
    vi.clearAllMocks();
    txClient.activity_event.create.mockResolvedValue({ id: 'ev1' });
    txClient.activity_event_specialist.create.mockImplementation((args: any) => {
      created.push(args.data);
      return Promise.resolve(args.data);
    });
    txClient.activity_event_specialist.createMany.mockResolvedValue({ count: 1 });
  });

  it('rejects when a non-creator specialist is not in the beneficiary office', async () => {
    // beneficiary has officeId, u2 is NOT in office
    mockUserOfficeFindMany.mockResolvedValue([]); // no links returned

    await expect(
      logEventService(
        makeCtx({ officeId: 'office-1' }),
        'b1',
        { activityId: 'a1', hours: 1, hoursKind: 'direct', specialistIds: ['u1', 'u2'] } as any,
      ),
    ).rejects.toMatchObject({ code: 'specialist_not_in_office' });
  });

  it('allows when all non-creator specialists are in office', async () => {
    mockUserOfficeFindMany.mockResolvedValue([{ userId: 'u2' }]); // u2 in office

    await expect(
      logEventService(
        makeCtx({ officeId: 'office-1' }),
        'b1',
        { activityId: 'a1', hours: 1, hoursKind: 'direct', specialistIds: ['u1', 'u2'] } as any,
      ),
    ).resolves.toBeDefined();
  });

  it('skips validation when beneficiary has no officeId', async () => {
    // officeId is null — no validation needed
    await expect(
      logEventService(
        makeCtx({ officeId: null }),
        'b1',
        { activityId: 'a1', hours: 1, hoursKind: 'direct', specialistIds: ['u1', 'u2'] } as any,
      ),
    ).resolves.toBeDefined();
    expect(mockUserOfficeFindMany).not.toHaveBeenCalled();
  });

  it('skips validation for creator-only events (no non-creator specialists)', async () => {
    // u1 is the creator — no other specialists to validate
    await expect(
      logEventService(
        makeCtx({ officeId: 'office-1' }),
        'b1',
        { activityId: 'a1', hours: 1, hoursKind: 'direct', specialistIds: ['u1'] } as any,
      ),
    ).resolves.toBeDefined();
    expect(mockUserOfficeFindMany).not.toHaveBeenCalled();
  });
});

describe('logBatchService — specialist office validation', () => {
  beforeEach(() => {
    created.length = 0;
    vi.clearAllMocks();
    txClient.activity_event.create.mockResolvedValue({ id: 'ev1' });
    txClient.activity_event_specialist.create.mockImplementation((args: any) => {
      created.push(args.data);
      return Promise.resolve(args.data);
    });
    txClient.activity_event_specialist.createMany.mockResolvedValue({ count: 1 });
  });

  it('rejects batch when a non-creator specialist is not in office', async () => {
    mockUserOfficeFindMany.mockResolvedValue([]); // u2 NOT in office

    await expect(
      logBatchService(
        makeCtx({ officeId: 'office-1' }),
        { activityId: 'a1', hours: 1, hoursKind: 'direct', beneficiaryIds: ['b1', 'b2'], specialistIds: ['u1', 'u2'] } as any,
      ),
    ).rejects.toMatchObject({ code: 'specialist_not_in_office' });
  });

  it('allows batch when all non-creator specialists are in office', async () => {
    mockUserOfficeFindMany.mockResolvedValue([{ userId: 'u2' }]); // u2 in office

    await expect(
      logBatchService(
        makeCtx({ officeId: 'office-1' }),
        { activityId: 'a1', hours: 1, hoursKind: 'direct', beneficiaryIds: ['b1', 'b2'], specialistIds: ['u1', 'u2'] } as any,
      ),
    ).resolves.toBeDefined();
  });
});
