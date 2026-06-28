import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ForbiddenError } from '@/server/http/errors';

const findMany = vi.fn();
vi.mock('@/server/prisma', () => ({ prisma: { beneficiary: { findMany: (...a: unknown[]) => findMany(...a) } } }));

const resolveReportOfficeScope = vi.fn();
vi.mock('../office-scope', () => ({ resolveReportOfficeScope: (...a: unknown[]) => resolveReportOfficeScope(...a) }));

import { beneficiaryList } from './beneficiary-list';

beforeEach(() => {
  findMany.mockReset().mockResolvedValue([{ id: 'b1' }]);
  resolveReportOfficeScope.mockReset();
});

function whereOf() {
  return findMany.mock.calls[0]?.[0]?.where as Record<string, unknown>;
}

describe('beneficiaryList report query', () => {
  it('admin with no officeId sees all (soft-deleted excluded)', async () => {
    resolveReportOfficeScope.mockResolvedValue({ isAdmin: true, officeIds: [] });
    await beneficiaryList({}, 'u1');
    expect(whereOf()).toEqual({ softDelete: false });
  });

  it('applies a status filter when provided', async () => {
    resolveReportOfficeScope.mockResolvedValue({ isAdmin: true, officeIds: [] });
    await beneficiaryList({ status: 'active' }, 'u1');
    expect(whereOf()).toMatchObject({ softDelete: false, status: 'active' });
  });

  it('non-admin requesting a permitted office is scoped to it', async () => {
    resolveReportOfficeScope.mockResolvedValue({ isAdmin: false, officeIds: ['o1', 'o2'] });
    await beneficiaryList({ officeId: 'o1' }, 'u1');
    expect(whereOf()).toMatchObject({ officeId: 'o1' });
  });

  it('non-admin requesting a forbidden office throws ForbiddenError', async () => {
    resolveReportOfficeScope.mockResolvedValue({ isAdmin: false, officeIds: ['o1'] });
    await expect(beneficiaryList({ officeId: 'o9' }, 'u1')).rejects.toBeInstanceOf(ForbiddenError);
    expect(findMany).not.toHaveBeenCalled();
  });

  it('admin requesting a specific office is allowed', async () => {
    resolveReportOfficeScope.mockResolvedValue({ isAdmin: true, officeIds: [] });
    await beneficiaryList({ officeId: 'oX' }, 'u1');
    expect(whereOf()).toMatchObject({ officeId: 'oX' });
  });

  it('non-admin with no offices and no officeId returns empty without querying', async () => {
    resolveReportOfficeScope.mockResolvedValue({ isAdmin: false, officeIds: [] });
    await expect(beneficiaryList({}, 'u1')).resolves.toEqual([]);
    expect(findMany).not.toHaveBeenCalled();
  });

  it('non-admin with offices and no officeId is scoped to the in-list', async () => {
    resolveReportOfficeScope.mockResolvedValue({ isAdmin: false, officeIds: ['o1', 'o2'] });
    await beneficiaryList({}, 'u1');
    expect(whereOf()).toMatchObject({ officeId: { in: ['o1', 'o2'] } });
  });
});
