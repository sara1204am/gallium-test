import { describe, it, expect, vi, beforeEach } from 'vitest';
import { logEventService } from './activity-event.service';

vi.mock('./beneficiary-access', () => ({ assertBeneficiaryAccess: vi.fn().mockResolvedValue(undefined) }));

const created: any[] = [];
const txClient = {
  activity_event: { create: vi.fn().mockResolvedValue({ id: 'ev1' }) },
  activity_event_specialist: { create: vi.fn((args: any) => { created.push(args.data); return Promise.resolve(args.data); }) },
};
function makeCtx() {
  return {
    user: { id: 'u1' },
    prisma: {
      activity: { findFirst: vi.fn().mockResolvedValue({ id: 'a1' }) },
      $transaction: async (fn: any) => fn(txClient),
    },
  } as any;
}

describe('logEventService — multi-specialist', () => {
  beforeEach(() => { created.length = 0; vi.clearAllMocks(); txClient.activity_event.create.mockResolvedValue({ id: 'ev1' }); txClient.activity_event_specialist.create.mockImplementation((args: any) => { created.push(args.data); return Promise.resolve(args.data); }); });
  it('creates one junction row per specialist with exactly one creator', async () => {
    await logEventService(makeCtx(), 'b1', { activityId: 'a1', hours: 1, hoursKind: 'direct', specialistIds: ['u1', 'u2'] } as any);
    expect(created).toHaveLength(2);
    expect(created.filter((r) => r.isCreator)).toHaveLength(1);
    expect(created.find((r) => r.isCreator).userId).toBe('u1');
  });
});
