import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as access from './beneficiary-access';
import * as repo from '../repositories/center-enrollment.repository';

vi.mock('./beneficiary-access', () => ({ assertBeneficiaryAccess: vi.fn() }));
vi.mock('../repositories/center-enrollment.repository', () => ({
  findById: vi.fn(),
  findOpen: vi.fn(),
  listByBeneficiary: vi.fn(),
  countActive: vi.fn(),
  create: vi.fn(),
  update: vi.fn(),
}));

import { enrollService, closeEnrollmentService, reenrollService } from './center-enrollment.service';
import { BadRequestError, NotFoundError } from '../http/errors';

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
  for (const fn of Object.values(repo)) {
    if (typeof fn === 'function') vi.mocked(fn as ReturnType<typeof vi.fn>).mockReset();
  }
});

describe('center-enrollment — enroll', () => {
  it('throws NotFound when center missing/inactive', async () => {
    const prisma = { center: { findFirst: vi.fn().mockResolvedValue(null) }, beneficiary: { findFirst: vi.fn() }, office_center: { findFirst: vi.fn() } };
    await expect(enrollService(makeCtx(prisma), 'b1', { centerId: 'c1' })).rejects.toBeInstanceOf(NotFoundError);
  });

  it('throws BadRequest when center not linked to beneficiary office', async () => {
    const prisma = {
      center: { findFirst: vi.fn().mockResolvedValue({ id: 'c1' }) },
      beneficiary: { findFirst: vi.fn().mockResolvedValue({ officeId: 'o1' }) },
      office_center: { findFirst: vi.fn().mockResolvedValue(null) },
    };
    await expect(enrollService(makeCtx(prisma), 'b1', { centerId: 'c1' })).rejects.toBeInstanceOf(BadRequestError);
  });

  it('is idempotent: returns existing open enrollment', async () => {
    const prisma = {
      center: { findFirst: vi.fn().mockResolvedValue({ id: 'c1' }) },
      beneficiary: { findFirst: vi.fn().mockResolvedValue({ officeId: null }) },
      office_center: { findFirst: vi.fn() },
    };
    vi.mocked(repo.findOpen).mockResolvedValue({ id: 'e1', status: 'open' } as never);
    const out = await enrollService(makeCtx(prisma), 'b1', { centerId: 'c1' });
    expect(out).toMatchObject({ id: 'e1' });
    expect(repo.create).not.toHaveBeenCalled();
  });

  it('creates a new open enrollment when none exists', async () => {
    const prisma = {
      center: { findFirst: vi.fn().mockResolvedValue({ id: 'c1' }) },
      beneficiary: { findFirst: vi.fn().mockResolvedValue({ officeId: null }) },
      office_center: { findFirst: vi.fn() },
    };
    vi.mocked(repo.findOpen).mockResolvedValue(null);
    vi.mocked(repo.create).mockResolvedValue({ id: 'e2', status: 'open' } as never);
    const out = await enrollService(makeCtx(prisma), 'b1', { centerId: 'c1' });
    expect(out).toMatchObject({ id: 'e2' });
    expect(repo.create).toHaveBeenCalled();
  });
});

describe('center-enrollment — close/reenroll', () => {
  const prisma = { center: { findFirst: vi.fn() }, beneficiary: { findFirst: vi.fn() }, office_center: { findFirst: vi.fn() } };

  it('close throws NotFound for foreign enrollment', async () => {
    vi.mocked(repo.findById).mockResolvedValue({ id: 'e1', beneficiaryId: 'OTHER' } as never);
    await expect(closeEnrollmentService(makeCtx(prisma), 'b1', 'e1')).rejects.toBeInstanceOf(NotFoundError);
  });

  it('close updates status to closed', async () => {
    vi.mocked(repo.findById).mockResolvedValue({ id: 'e1', beneficiaryId: 'b1', status: 'open' } as never);
    vi.mocked(repo.update).mockResolvedValue({ id: 'e1', status: 'closed' } as never);
    const out = await closeEnrollmentService(makeCtx(prisma), 'b1', 'e1', 'done');
    expect(out).toMatchObject({ status: 'closed' });
    expect(repo.update).toHaveBeenCalled();
  });

  it('reenroll reopens a closed enrollment', async () => {
    vi.mocked(repo.findById).mockResolvedValue({ id: 'e1', beneficiaryId: 'b1', status: 'closed' } as never);
    vi.mocked(repo.update).mockResolvedValue({ id: 'e1', status: 'open' } as never);
    const out = await reenrollService(makeCtx(prisma), 'b1', 'e1');
    expect(out).toMatchObject({ status: 'open' });
  });
});
