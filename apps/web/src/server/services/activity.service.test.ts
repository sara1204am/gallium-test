import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as acl from '../auth/acl';
import * as repo from '../repositories/activity.repository';

vi.mock('../auth/acl', () => ({ enforce: vi.fn() }));
vi.mock('../repositories/activity.repository', () => ({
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
  createActivityService,
  updateActivityService,
  getActivityService,
  deleteActivityService,
} from './activity.service';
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

const fakeActivity = { id: 'a1', code: 'ACT', name: 'Act', softDelete: false, status: true } as repo.ActivityRow;

beforeEach(() => {
  vi.mocked(acl.enforce).mockReset().mockResolvedValue(true);
  for (const fn of Object.values(repo)) {
    if (typeof fn === 'function') vi.mocked(fn as ReturnType<typeof vi.fn>).mockReset();
  }
});

describe('activity.service — create', () => {
  it('throws ForbiddenError when write denied', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(false);
    await expect(createActivityService(ctx, { code: 'ACT', name: 'Act' })).rejects.toBeInstanceOf(ForbiddenError);
  });
  it('throws ConflictError when code exists', async () => {
    vi.mocked(repo.checkCodeExists).mockResolvedValue(true);
    await expect(createActivityService(ctx, { code: 'ACT', name: 'Act' })).rejects.toBeInstanceOf(ConflictError);
  });
  it('creates when permitted and code free', async () => {
    vi.mocked(repo.checkCodeExists).mockResolvedValue(false);
    vi.mocked(repo.create).mockResolvedValue(fakeActivity);
    await expect(createActivityService(ctx, { code: 'ACT', name: 'Act' })).resolves.toMatchObject({ id: 'a1' });
  });
});

describe('activity.service — update/get/delete', () => {
  it('update throws NotFound when missing', async () => {
    vi.mocked(repo.findById).mockResolvedValue(null);
    await expect(updateActivityService(ctx, 'x', { name: 'N' })).rejects.toBeInstanceOf(NotFoundError);
  });
  it('get returns row', async () => {
    vi.mocked(repo.findById).mockResolvedValue(fakeActivity);
    await expect(getActivityService(ctx, 'a1')).resolves.toMatchObject({ code: 'ACT' });
  });
  it('delete soft-deletes when found', async () => {
    vi.mocked(repo.findById).mockResolvedValue(fakeActivity);
    vi.mocked(repo.softDelete).mockResolvedValue({ ...fakeActivity, softDelete: true });
    await deleteActivityService(ctx, 'a1');
    expect(repo.softDelete).toHaveBeenCalledWith(expect.anything(), 'a1');
  });
});
