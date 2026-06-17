import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as acl from '../auth/acl';
import * as repo from '../repositories/center.repository';

vi.mock('../auth/acl', () => ({ enforce: vi.fn() }));
vi.mock('../repositories/center.repository', () => ({
  checkCodeExists: vi.fn(),
  findById: vi.fn(),
  findByCode: vi.fn(),
  list: vi.fn(),
  create: vi.fn(),
  update: vi.fn(),
  softDelete: vi.fn(),
  summary: vi.fn(),
}));

import {
  createCenterService,
  updateCenterService,
  getCenterService,
  deleteCenterService,
} from './center.service';
import { ConflictError, ForbiddenError, NotFoundError } from '../http/errors';

const ctx = {
  requestId: 'r1',
  ip: '127.0.0.1',
  prisma: {} as never,
  prismaReplica: null,
  redis: {} as never,
  qc: {} as never,
  logger: { info: vi.fn(), error: vi.fn() } as never,
  user: { id: 'u1', email: 'a@b.com', roles: ['admin'], officeIds: ['o1'] },
} as never;

const fakeCenter = { id: 'c1', code: 'HQ', name: 'HQ', softDelete: false, status: true } as repo.CenterRow;

beforeEach(() => {
  vi.mocked(acl.enforce).mockReset().mockResolvedValue(true);
  for (const fn of Object.values(repo)) {
    if (typeof fn === 'function') vi.mocked(fn as ReturnType<typeof vi.fn>).mockReset();
  }
});

describe('center.service — create', () => {
  it('throws ForbiddenError when write denied', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(false);
    await expect(createCenterService(ctx, { code: 'HQ', name: 'HQ' })).rejects.toBeInstanceOf(ForbiddenError);
  });

  it('throws ConflictError when code exists', async () => {
    vi.mocked(repo.checkCodeExists).mockResolvedValue(true);
    await expect(createCenterService(ctx, { code: 'HQ', name: 'HQ' })).rejects.toBeInstanceOf(ConflictError);
  });

  it('creates when permitted and code free', async () => {
    vi.mocked(repo.checkCodeExists).mockResolvedValue(false);
    vi.mocked(repo.create).mockResolvedValue(fakeCenter);
    await expect(createCenterService(ctx, { code: 'HQ', name: 'HQ' })).resolves.toMatchObject({ id: 'c1' });
  });
});

describe('center.service — update/get/delete', () => {
  it('update throws NotFound when missing', async () => {
    vi.mocked(repo.findById).mockResolvedValue(null);
    await expect(updateCenterService(ctx, 'x', { name: 'N' })).rejects.toBeInstanceOf(NotFoundError);
  });
  it('get returns row', async () => {
    vi.mocked(repo.findById).mockResolvedValue(fakeCenter);
    await expect(getCenterService(ctx, 'c1')).resolves.toMatchObject({ code: 'HQ' });
  });
  it('delete soft-deletes when found', async () => {
    vi.mocked(repo.findById).mockResolvedValue(fakeCenter);
    vi.mocked(repo.softDelete).mockResolvedValue({ ...fakeCenter, softDelete: true });
    await deleteCenterService(ctx, 'c1');
    expect(repo.softDelete).toHaveBeenCalledWith(expect.anything(), 'c1');
  });
});
