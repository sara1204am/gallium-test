import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as access from './beneficiary-access';
import * as enrollRepo from '../repositories/center-enrollment.repository';

vi.mock('./beneficiary-access', () => ({ assertBeneficiaryAccess: vi.fn() }));
vi.mock('../repositories/center-enrollment.repository', () => ({ countActive: vi.fn() }));
vi.mock('./required-doc.service', () => ({ countMissingRequiredDocs: vi.fn() }));

import { closePreconditionsService, closeCaseService, reopenCaseService } from './beneficiary-case.service';
import { countMissingRequiredDocs } from './required-doc.service';
import { ConflictError } from '../http/errors';

function makeCtx() {
  const update = vi.fn().mockResolvedValue({ id: 'b1', caseStatus: 'closed' });
  const ctx = {
    requestId: 'r1',
    ip: '1',
    prisma: { beneficiary: { update } },
    prismaReplica: null,
    redis: {} as never,
    qc: {} as never,
    logger: { info: vi.fn() } as never,
    user: { id: 'u1', email: 'a@b', roles: ['admin'], officeIds: [] },
  } as never;
  return { ctx, update };
}

beforeEach(() => {
  vi.mocked(access.assertBeneficiaryAccess).mockReset().mockResolvedValue({ id: 'b1' } as never);
  vi.mocked(enrollRepo.countActive).mockReset();
  vi.mocked(countMissingRequiredDocs).mockReset().mockResolvedValue(0);
});

describe('beneficiary-case', () => {
  it('preconditions: canClose=false when active enrollments exist', async () => {
    vi.mocked(enrollRepo.countActive).mockResolvedValue(2);
    const { ctx } = makeCtx();
    await expect(closePreconditionsService(ctx, 'b1')).resolves.toMatchObject({ activeEnrollments: 2, canClose: false });
  });

  it('close throws Conflict when active enrollments remain', async () => {
    vi.mocked(enrollRepo.countActive).mockResolvedValue(1);
    const { ctx, update } = makeCtx();
    await expect(closeCaseService(ctx, 'b1', 'x')).rejects.toBeInstanceOf(ConflictError);
    expect(update).not.toHaveBeenCalled();
  });

  it('close updates caseStatus when no active enrollments', async () => {
    vi.mocked(enrollRepo.countActive).mockResolvedValue(0);
    const { ctx, update } = makeCtx();
    await closeCaseService(ctx, 'b1', 'finished');
    expect(update).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ caseStatus: 'closed' }) }),
    );
  });

  it('reopen clears closed fields', async () => {
    const { ctx, update } = makeCtx();
    await reopenCaseService(ctx, 'b1');
    expect(update).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ caseStatus: 'open', caseClosedAt: null }) }),
    );
  });
});
