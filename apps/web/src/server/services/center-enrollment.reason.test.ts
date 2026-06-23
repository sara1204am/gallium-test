import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../repositories/center-enrollment.repository');
vi.mock('./beneficiary-access', () => ({ assertBeneficiaryAccess: vi.fn().mockResolvedValue(undefined) }));

import * as repo from '../repositories/center-enrollment.repository';
import { enrollService, closeEnrollmentService } from './center-enrollment.service';

function makeCtx() {
  return {
    requestId: 'test',
    ip: '127.0.0.1',
    redis: {} as never,
    qc: {} as never,
    logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } as never,
    user: { id: 'u1', email: 'e@e.com', roles: ['editor'], officeIds: ['o1'] },
    prisma: {
      center: { findFirst: vi.fn().mockResolvedValue({ id: 'c1' }) },
      beneficiary: { findFirst: vi.fn().mockResolvedValue({ officeId: null }) },
      center_enrollment: {
        findFirst: vi.fn(),
        update: vi.fn(),
      },
    },
  } as any;
}

describe('enrollService — enrollmentReasonCode', () => {
  beforeEach(() => vi.clearAllMocks());

  it('passes enrollmentReasonCode through to repo.create', async () => {
    vi.mocked(repo.findOpen).mockResolvedValue(null as any);
    vi.mocked(repo.create).mockResolvedValue({ id: 'e1' } as any);

    await enrollService(makeCtx(), 'b1', {
      centerId: 'c1',
      enrollmentReasonCode: 'new_referral',
    } as any);

    expect(repo.create).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ enrollmentReasonCode: 'new_referral' }),
    );
  });
});

describe('closeEnrollmentService — closureReasonCode', () => {
  beforeEach(() => vi.clearAllMocks());

  it('passes closureReasonCode through to repo.update', async () => {
    vi.mocked(repo.findById).mockResolvedValue({
      id: 'e1',
      beneficiaryId: 'b1',
      status: 'open',
    } as any);
    vi.mocked(repo.update).mockResolvedValue({ id: 'e1', status: 'closed' } as any);

    await closeEnrollmentService(makeCtx(), 'b1', 'e1', undefined, 'family_request');

    expect(repo.update).toHaveBeenCalledWith(
      expect.anything(),
      'e1',
      expect.objectContaining({ closureReasonCode: 'family_request' }),
    );
  });
});
