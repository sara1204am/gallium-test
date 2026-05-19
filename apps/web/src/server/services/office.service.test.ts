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
}));

import {
  listOfficeTreeService,
  listOfficesFlatService,
  getOfficeService,
  createOfficeService,
  updateOfficeService,
  moveOfficeService,
  deleteOfficeService,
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
    vi.mocked(repo.findOfficeById).mockResolvedValue(null);
    await expect(deleteOfficeService(ctx, 'missing')).rejects.toBeInstanceOf(NotFoundError);
  });

  it('soft-deletes office when permitted and found', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(true);
    vi.mocked(repo.findOfficeById).mockResolvedValue(fakeOffice);
    vi.mocked(repo.softDeleteOffice).mockResolvedValue(undefined);
    await expect(deleteOfficeService(ctx, 'o1')).resolves.toBeUndefined();
    expect(repo.softDeleteOffice).toHaveBeenCalledWith({}, 'o1');
  });
});
