import { describe, it, expect, vi, beforeEach } from 'vitest';
import { ForbiddenError, NotFoundError } from '../http/errors';

// ── Mocks ────────────────────────────────────────────────────────────────────

vi.mock('../auth/acl', () => ({ enforce: vi.fn().mockResolvedValue(true) }));

// Use vi.hoisted so the mock fn reference is available when vi.mock is hoisted.
const { mockAssertBeneficiaryAccess } = vi.hoisted(() => ({
  mockAssertBeneficiaryAccess: vi.fn(),
}));

vi.mock('./beneficiary-access', () => ({
  assertBeneficiaryAccess: mockAssertBeneficiaryAccess,
}));

import { logBatchService } from './activity-event.service';

// ── Helpers ──────────────────────────────────────────────────────────────────

const txClient = {
  activity_event: { create: vi.fn().mockResolvedValue({ id: 'ev1' }) },
  activity_event_specialist: { createMany: vi.fn().mockResolvedValue({ count: 1 }) },
};

function makeCtx() {
  return {
    user: { id: 'u1', roles: ['editor'], officeIds: ['o1'] },
    prisma: {
      activity: { findFirst: vi.fn().mockResolvedValue({ id: 'a1' }) },
      // office-scope validation: beneficiaries have no officeId → specialist check is skipped
      beneficiary: { findMany: vi.fn().mockResolvedValue([]) },
      $transaction: vi.fn().mockImplementation(async (fn: (tx: typeof txClient) => Promise<unknown>) => fn(txClient)),
    },
  } as unknown as Parameters<typeof logBatchService>[0];
}

const validInput = {
  activityId: 'a1',
  beneficiaryIds: ['b1', 'b2', 'b3'],
  hours: 1,
  hoursKind: 'direct' as const,
};

// ── Tests ─────────────────────────────────────────────────────────────────────

describe('logBatchService — per-beneficiary access guard (IDOR fix)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockAssertBeneficiaryAccess.mockResolvedValue(undefined);
    txClient.activity_event.create.mockResolvedValue({ id: 'ev1' });
    txClient.activity_event_specialist.createMany.mockResolvedValue({ count: 1 });
  });

  it('calls assertBeneficiaryAccess for every beneficiaryId with write action', async () => {
    await logBatchService(makeCtx(), validInput);

    // One call per beneficiary id in the input array
    expect(mockAssertBeneficiaryAccess).toHaveBeenCalledTimes(3);
    expect(mockAssertBeneficiaryAccess).toHaveBeenCalledWith(expect.anything(), 'b1', 'write');
    expect(mockAssertBeneficiaryAccess).toHaveBeenCalledWith(expect.anything(), 'b2', 'write');
    expect(mockAssertBeneficiaryAccess).toHaveBeenCalledWith(expect.anything(), 'b3', 'write');
  });

  it('rejects (throws) when assertBeneficiaryAccess denies access for one of the ids', async () => {
    // b2 is outside the caller's scope — simulate the guard throwing a 404
    mockAssertBeneficiaryAccess.mockImplementation(async (_ctx: unknown, bid: string) => {
      if (bid === 'b2') throw new NotFoundError('Beneficiary b2 not found');
    });

    await expect(logBatchService(makeCtx(), validInput)).rejects.toBeInstanceOf(NotFoundError);

    // Access was checked for b1 before hitting b2
    expect(mockAssertBeneficiaryAccess).toHaveBeenCalledWith(expect.anything(), 'b1', 'write');
    expect(mockAssertBeneficiaryAccess).toHaveBeenCalledWith(expect.anything(), 'b2', 'write');

    // Verify single-beneficiary batch also rejects
    await expect(logBatchService(makeCtx(), { ...validInput, beneficiaryIds: ['b2'] })).rejects.toThrow();
  });

  it('rejects with ForbiddenError when assertBeneficiaryAccess throws ForbiddenError for a beneficiary', async () => {
    mockAssertBeneficiaryAccess.mockImplementation(async (_ctx: unknown, bid: string) => {
      if (bid === 'b3') throw new ForbiddenError('beneficiary_write_denied');
    });

    await expect(logBatchService(makeCtx(), validInput)).rejects.toBeInstanceOf(ForbiddenError);
  });

  it('succeeds and writes events when all beneficiaries are accessible', async () => {
    const result = await logBatchService(makeCtx(), validInput);

    expect(result.count).toBe(3);
    expect(typeof result.sessionId).toBe('string');
    expect(result.sessionId).toHaveLength(36); // UUID
  });

  it('shares the same sessionId across all events in the batch', async () => {
    const ctx = makeCtx();
    const result = await logBatchService(ctx, validInput);

    // The transaction ran: one activity_event.create per beneficiary
    expect(txClient.activity_event.create).toHaveBeenCalledTimes(3);

    // All three creates should have received the same sessionId
    const sessionIds = txClient.activity_event.create.mock.calls.map(
      (call) => (call[0] as { data: { sessionId: string } }).data.sessionId,
    );
    expect(new Set(sessionIds).size).toBe(1);
    expect(sessionIds[0]).toBe(result.sessionId);
  });
});
