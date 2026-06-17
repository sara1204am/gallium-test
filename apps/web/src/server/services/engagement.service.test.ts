import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as access from './beneficiary-access';
import * as repo from '../repositories/engagement.repository';

vi.mock('./beneficiary-access', () => ({ assertBeneficiaryAccess: vi.fn() }));
vi.mock('../repositories/engagement.repository', () => ({
  findById: vi.fn(),
  findOpen: vi.fn(),
  listByBeneficiary: vi.fn(),
  create: vi.fn(),
  update: vi.fn(),
}));

import { subscribeEngagementService, closeEngagementService } from './engagement.service';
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
  for (const fn of Object.values(repo)) {
    if (typeof fn === 'function') vi.mocked(fn as ReturnType<typeof vi.fn>).mockReset();
  }
});

describe('engagement — subscribe', () => {
  it('throws NotFound when pathway missing/inactive', async () => {
    const prisma = { pathway: { findFirst: vi.fn().mockResolvedValue(null) } };
    await expect(subscribeEngagementService(makeCtx(prisma), 'b1', { pathwayId: 'p1' })).rejects.toBeInstanceOf(
      NotFoundError,
    );
  });

  it('is idempotent when an open engagement exists', async () => {
    const prisma = { pathway: { findFirst: vi.fn().mockResolvedValue({ id: 'p1' }) } };
    vi.mocked(repo.findOpen).mockResolvedValue({ id: 'g1', engagementStatus: 'open' } as never);
    const out = await subscribeEngagementService(makeCtx(prisma), 'b1', { pathwayId: 'p1' });
    expect(out).toMatchObject({ id: 'g1' });
    expect(repo.create).not.toHaveBeenCalled();
  });

  it('creates a new engagement', async () => {
    const prisma = { pathway: { findFirst: vi.fn().mockResolvedValue({ id: 'p1' }) } };
    vi.mocked(repo.findOpen).mockResolvedValue(null);
    vi.mocked(repo.create).mockResolvedValue({ id: 'g2', engagementStatus: 'open' } as never);
    const out = await subscribeEngagementService(makeCtx(prisma), 'b1', { pathwayId: 'p1' });
    expect(out).toMatchObject({ id: 'g2' });
  });
});

describe('engagement — close', () => {
  it('throws NotFound for foreign engagement', async () => {
    vi.mocked(repo.findById).mockResolvedValue({ id: 'g1', beneficiaryId: 'OTHER' } as never);
    await expect(closeEngagementService(makeCtx({}), 'b1', 'g1')).rejects.toBeInstanceOf(NotFoundError);
  });
  it('closes an open engagement', async () => {
    vi.mocked(repo.findById).mockResolvedValue({ id: 'g1', beneficiaryId: 'b1', engagementStatus: 'open' } as never);
    vi.mocked(repo.update).mockResolvedValue({ id: 'g1', engagementStatus: 'closed' } as never);
    const out = await closeEngagementService(makeCtx({}), 'b1', 'g1', 'done');
    expect(out).toMatchObject({ engagementStatus: 'closed' });
  });
});
