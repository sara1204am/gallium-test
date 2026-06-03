import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as acl from '../auth/acl';
import * as repo from '../repositories/office.repository';

vi.mock('../auth/acl', () => ({ enforce: vi.fn() }));

vi.mock('../repositories/office.repository', () => ({
  findAllOffices: vi.fn(),
  findOfficeById: vi.fn(),
  listOffices: vi.fn(),
  checkCodeExists: vi.fn(),
  createOffice: vi.fn(),
  updateOffice: vi.fn(),
  softDeleteOffice: vi.fn(),
  getAncestorIds: vi.fn(),
  findTrashedOffices: vi.fn(),
  findOfficeByIdIncludingDeleted: vi.fn(),
  restoreOffice: vi.fn(),
}));

import {
  listOfficeTreeService,
  listOfficesFlatService,
  getOfficeService,
  createOfficeService,
  updateOfficeService,
  moveOfficeService,
  deleteOfficeService,
  listTrashService,
  restoreOfficeService,
  getOfficeStatsService,
} from './office.service';
import { BadRequestError, ConflictError, ForbiddenError, NotFoundError } from '../http/errors';

const loggerMock = { info: vi.fn(), error: vi.fn(), child: () => ({ info: vi.fn() }) };

const ctx = {
  requestId: 'r1',
  ip: '127.0.0.1',
  prisma: {} as never,
  prismaReplica: null,
  redis: {} as never,
  qc: {} as never,
  logger: loggerMock as never,
  user: { id: 'u1', email: 'a@b.com', roles: ['admin'], officeIds: ['o1'] },
};

const ctxNoUser = { ...ctx, user: undefined };

const fakeOffice = {
  id: 'o1',
  name: 'HQ',
  code: 'HQ',
  officeDependencyId: null,
  status: true,
  softDelete: false,
  createdAt: new Date(),
} as import('../repositories/office.repository').OfficeRow;

beforeEach(() => {
  vi.mocked(acl.enforce).mockReset();
  for (const fn of Object.values(repo)) {
    if (typeof fn === 'function') vi.mocked(fn as ReturnType<typeof vi.fn>).mockReset();
  }
  vi.mocked(loggerMock.info).mockReset();
});

describe('office.service — unauthenticated', () => {
  it('listOfficeTreeService throws ForbiddenError when no user', async () => {
    await expect(listOfficeTreeService(ctxNoUser)).rejects.toBeInstanceOf(ForbiddenError);
  });

  it('listOfficesFlatService throws ForbiddenError when no user', async () => {
    await expect(listOfficesFlatService(ctxNoUser, { limit: 10 })).rejects.toBeInstanceOf(ForbiddenError);
  });

  it('getOfficeService throws ForbiddenError when no user', async () => {
    await expect(getOfficeService(ctxNoUser, 'o1')).rejects.toBeInstanceOf(ForbiddenError);
  });

  it('createOfficeService throws ForbiddenError when no user', async () => {
    await expect(createOfficeService(ctxNoUser, { code: 'X' })).rejects.toBeInstanceOf(ForbiddenError);
  });
});

describe('office.service — listOfficeTreeService', () => {
  it('returns all offices when superadmin (canReadAll)', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(true);
    vi.mocked(repo.findAllOffices).mockResolvedValue([fakeOffice]);
    const result = await listOfficeTreeService(ctx);
    expect(result).toHaveLength(1);
    // canReadAll=true → called without the officeIds filter
    expect(repo.findAllOffices).toHaveBeenCalledWith({});
  });

  it('returns scoped offices when not superadmin', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(false);
    vi.mocked(repo.findAllOffices).mockResolvedValue([fakeOffice]);
    await listOfficeTreeService(ctx);
    expect(repo.findAllOffices).toHaveBeenCalledWith({}, { officeIds: ['o1'] });
  });
});

describe('office.service — getOfficeService', () => {
  it('throws ForbiddenError when not admin and officeId not in user officeIds', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(false);
    await expect(getOfficeService(ctx, 'other-office')).rejects.toBeInstanceOf(ForbiddenError);
  });

  it('throws NotFoundError when office not found', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(true);
    vi.mocked(repo.findOfficeById).mockResolvedValue(null);
    await expect(getOfficeService(ctx, 'missing')).rejects.toBeInstanceOf(NotFoundError);
  });

  it('returns office when found and permitted', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(true);
    vi.mocked(repo.findOfficeById).mockResolvedValue(fakeOffice);
    await expect(getOfficeService(ctx, 'o1')).resolves.toMatchObject({ id: 'o1' });
  });

  it('allows access when office is in user officeIds (scoped user)', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(false);
    vi.mocked(repo.findOfficeById).mockResolvedValue(fakeOffice);
    await expect(getOfficeService(ctx, 'o1')).resolves.toMatchObject({ id: 'o1' });
  });
});

describe('office.service — createOfficeService', () => {
  it('throws ForbiddenError when write denied', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(false);
    await expect(createOfficeService(ctx, { code: 'X' })).rejects.toBeInstanceOf(ForbiddenError);
  });

  it('throws ConflictError when code already exists', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(true);
    vi.mocked(repo.checkCodeExists).mockResolvedValue(true);
    await expect(createOfficeService(ctx, { code: 'HQ' })).rejects.toBeInstanceOf(ConflictError);
  });

  it('throws NotFoundError when parent not found', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(true);
    vi.mocked(repo.checkCodeExists).mockResolvedValue(false);
    vi.mocked(repo.findOfficeById).mockResolvedValue(null);
    await expect(createOfficeService(ctx, { code: 'X', parentId: 'missing' })).rejects.toBeInstanceOf(NotFoundError);
  });

  it('creates office when permitted and valid', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(true);
    vi.mocked(repo.checkCodeExists).mockResolvedValue(false);
    vi.mocked(repo.createOffice).mockResolvedValue(fakeOffice);
    await expect(createOfficeService(ctx, { code: 'HQ' })).resolves.toMatchObject({ id: 'o1' });
  });
});

describe('office.service — updateOfficeService', () => {
  it('throws ForbiddenError when write denied and office not in user officeIds', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(false);
    // 'other' is not in ctx.user.officeIds=['o1'], so requireOfficeWrite throws
    await expect(updateOfficeService(ctx, 'other', { name: 'X' })).rejects.toBeInstanceOf(ForbiddenError);
  });

  it('throws NotFoundError when office not found', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(true);
    vi.mocked(repo.findOfficeById).mockResolvedValue(null);
    await expect(updateOfficeService(ctx, 'missing', { name: 'X' })).rejects.toBeInstanceOf(NotFoundError);
  });

  it('throws ConflictError when new code already taken', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(true);
    vi.mocked(repo.findOfficeById).mockResolvedValue(fakeOffice);
    vi.mocked(repo.checkCodeExists).mockResolvedValue(true);
    await expect(updateOfficeService(ctx, 'o1', { code: 'OTHER' })).rejects.toBeInstanceOf(ConflictError);
  });

  it('updates office when permitted and valid', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(true);
    vi.mocked(repo.findOfficeById).mockResolvedValue(fakeOffice);
    vi.mocked(repo.checkCodeExists).mockResolvedValue(false);
    vi.mocked(repo.updateOffice).mockResolvedValue({ ...fakeOffice, name: 'HQ2' });
    await expect(updateOfficeService(ctx, 'o1', { name: 'HQ2' })).resolves.toMatchObject({ name: 'HQ2' });
  });
});

describe('office.service — moveOfficeService', () => {
  it('throws NotFoundError when office not found', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(true);
    vi.mocked(repo.findOfficeById).mockResolvedValue(null);
    await expect(moveOfficeService(ctx, 'missing', 'p1')).rejects.toBeInstanceOf(NotFoundError);
  });

  it('throws BadRequestError when cycle detected (self-reference)', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(true);
    vi.mocked(repo.findOfficeById).mockResolvedValue(fakeOffice);
    vi.mocked(repo.getAncestorIds).mockResolvedValue([]);
    await expect(moveOfficeService(ctx, 'o1', 'o1')).rejects.toBeInstanceOf(BadRequestError);
  });

  it('throws BadRequestError when cycle detected (ancestor loop)', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(true);
    vi.mocked(repo.findOfficeById).mockResolvedValueOnce(fakeOffice).mockResolvedValueOnce({ ...fakeOffice, id: 'p1' });
    vi.mocked(repo.getAncestorIds).mockResolvedValue(['o1']); // o1 is an ancestor of p1 → cycle
    await expect(moveOfficeService(ctx, 'o1', 'p1')).rejects.toBeInstanceOf(BadRequestError);
  });

  it('moves office to null parent (root)', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(true);
    vi.mocked(repo.findOfficeById).mockResolvedValue(fakeOffice);
    vi.mocked(repo.updateOffice).mockResolvedValue({ ...fakeOffice, officeDependencyId: null });
    await expect(moveOfficeService(ctx, 'o1', null)).resolves.toMatchObject({ officeDependencyId: null });
  });
});

describe('office.service — deleteOfficeService', () => {
  it('throws ForbiddenError when write denied and office not in user officeIds', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(false);
    await expect(deleteOfficeService(ctx, 'other')).rejects.toBeInstanceOf(ForbiddenError);
  });

  it('throws NotFoundError when office not found', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(true);
    vi.mocked(repo.findOfficeByIdIncludingDeleted).mockResolvedValue(null);
    await expect(deleteOfficeService(ctx, 'missing')).rejects.toBeInstanceOf(NotFoundError);
  });

  it('soft-deletes office when permitted and found', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(true);
    vi.mocked(repo.findOfficeByIdIncludingDeleted).mockResolvedValue(fakeOffice);
    vi.mocked(repo.softDeleteOffice).mockResolvedValue(undefined);
    await expect(deleteOfficeService(ctx, 'o1')).resolves.toBeUndefined();
    expect(repo.softDeleteOffice).toHaveBeenCalledWith({}, 'o1');
  });
});

describe('office.service — listTrashService', () => {
  it('throws ForbiddenError when no user', async () => {
    await expect(listTrashService(ctxNoUser)).rejects.toBeInstanceOf(ForbiddenError);
  });

  it('returns all trashed offices when superadmin (canReadAll)', async () => {
    const trashedOffice = { ...fakeOffice, softDelete: true };
    vi.mocked(acl.enforce).mockResolvedValue(true);
    vi.mocked(repo.findTrashedOffices).mockResolvedValue([trashedOffice]);
    const result = await listTrashService(ctx);
    expect(result).toHaveLength(1);
    expect(repo.findTrashedOffices).toHaveBeenCalledWith({});
  });

  it('returns scoped trashed offices when not superadmin', async () => {
    const trashedOffice = { ...fakeOffice, softDelete: true };
    vi.mocked(acl.enforce).mockResolvedValue(false);
    vi.mocked(repo.findTrashedOffices).mockResolvedValue([trashedOffice]);
    await listTrashService(ctx);
    expect(repo.findTrashedOffices).toHaveBeenCalledWith({}, { officeIds: ['o1'] });
  });
});

describe('office.service — restoreOfficeService', () => {
  it('throws ForbiddenError when write denied and office not in user officeIds', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(false);
    await expect(restoreOfficeService(ctx, 'other')).rejects.toBeInstanceOf(ForbiddenError);
  });

  it('throws NotFoundError when office not found (including deleted)', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(true);
    vi.mocked(repo.findOfficeByIdIncludingDeleted).mockResolvedValue(null);
    await expect(restoreOfficeService(ctx, 'missing')).rejects.toBeInstanceOf(NotFoundError);
  });

  it('restores office when permitted and found', async () => {
    const restoredOffice = { ...fakeOffice, softDelete: false, status: true };
    vi.mocked(acl.enforce).mockResolvedValue(true);
    vi.mocked(repo.findOfficeByIdIncludingDeleted).mockResolvedValue({ ...fakeOffice, softDelete: true });
    vi.mocked(repo.restoreOffice).mockResolvedValue(restoredOffice);
    const result = await restoreOfficeService(ctx, 'o1');
    expect(result).toMatchObject({ id: 'o1', softDelete: false, status: true });
    expect(repo.restoreOffice).toHaveBeenCalledWith({}, 'o1');
  });
});

// ── getOfficeStatsService ──────────────────────────────────────────────────

const beneficiaryCountMock = vi.fn();
const dmsCountMock = vi.fn();
const queryRawMock = vi.fn();

const fakeOfficeWithBudget = {
  ...fakeOffice,
  aiMonthlyLimitUsd: 50,
} as import('../repositories/office.repository').OfficeRow;

const ctxStats = {
  ...ctx,
  prisma: {
    beneficiary: { count: beneficiaryCountMock },
    dms: { count: dmsCountMock },
    $queryRaw: queryRawMock,
  } as never,
};

beforeEach(() => {
  beneficiaryCountMock.mockReset();
  dmsCountMock.mockReset();
  queryRawMock.mockReset();
});

describe('office.service — getOfficeStatsService', () => {
  it('throws ForbiddenError when no user', async () => {
    await expect(
      getOfficeStatsService({ ...ctxStats, user: undefined }, 'o1'),
    ).rejects.toBeInstanceOf(ForbiddenError);
  });

  it('throws ForbiddenError when scoped user lacks access to the office', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(false);
    await expect(
      getOfficeStatsService(ctxStats, 'other-office'),
    ).rejects.toBeInstanceOf(ForbiddenError);
  });

  it('throws NotFoundError when office not found', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(true);
    vi.mocked(repo.findOfficeById).mockResolvedValue(null);
    await expect(getOfficeStatsService(ctxStats, 'missing')).rejects.toBeInstanceOf(NotFoundError);
  });

  it('returns correct stats including AI spend from $queryRaw', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(true);
    vi.mocked(repo.findOfficeById).mockResolvedValue(fakeOfficeWithBudget);
    beneficiaryCountMock.mockResolvedValue(42);
    dmsCountMock.mockResolvedValue(7);
    queryRawMock.mockResolvedValue([{ usd_estimate: '12.34' }]);

    const result = await getOfficeStatsService(ctxStats, 'o1');

    expect(result).toEqual({
      beneficiaryCount: 42,
      documentCount: 7,
      aiUsageCurrentMonthUsd: 12.34,
      aiMonthlyLimitUsd: 50,
    });
  });

  it('returns aiUsageCurrentMonthUsd=0 when no spend rows exist', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(true);
    vi.mocked(repo.findOfficeById).mockResolvedValue(fakeOfficeWithBudget);
    beneficiaryCountMock.mockResolvedValue(0);
    dmsCountMock.mockResolvedValue(0);
    queryRawMock.mockResolvedValue([]);

    const result = await getOfficeStatsService(ctxStats, 'o1');

    expect(result.aiUsageCurrentMonthUsd).toBe(0);
  });

  it('allows access when office is in user officeIds (scoped user)', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(false);
    vi.mocked(repo.findOfficeById).mockResolvedValue(fakeOfficeWithBudget);
    beneficiaryCountMock.mockResolvedValue(5);
    dmsCountMock.mockResolvedValue(3);
    queryRawMock.mockResolvedValue([{ usd_estimate: '0.50' }]);

    // 'o1' is in ctx.user.officeIds — should not throw
    const result = await getOfficeStatsService(ctxStats, 'o1');
    expect(result.beneficiaryCount).toBe(5);
  });
});
