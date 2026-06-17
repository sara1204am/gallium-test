import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as acl from '../auth/acl';
import * as repo from '../repositories/service.repository';

vi.mock('../auth/acl', () => ({ enforce: vi.fn() }));
vi.mock('../repositories/service.repository', () => ({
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
  createServiceService,
  updateServiceService,
  getServiceService,
  deleteServiceService,
} from './service.service';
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

const fakeService = { id: 's1', code: 'SVC', name: 'Svc', softDelete: false, status: true } as repo.ServiceRow;

beforeEach(() => {
  vi.mocked(acl.enforce).mockReset().mockResolvedValue(true);
  for (const fn of Object.values(repo)) {
    if (typeof fn === 'function') vi.mocked(fn as ReturnType<typeof vi.fn>).mockReset();
  }
});

describe('service.service — create', () => {
  it('throws ForbiddenError when write denied', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(false);
    await expect(createServiceService(ctx, { code: 'SVC', name: 'Svc' })).rejects.toBeInstanceOf(ForbiddenError);
  });
  it('throws ConflictError when code exists', async () => {
    vi.mocked(repo.checkCodeExists).mockResolvedValue(true);
    await expect(createServiceService(ctx, { code: 'SVC', name: 'Svc' })).rejects.toBeInstanceOf(ConflictError);
  });
  it('creates when permitted and code free', async () => {
    vi.mocked(repo.checkCodeExists).mockResolvedValue(false);
    vi.mocked(repo.create).mockResolvedValue(fakeService);
    await expect(createServiceService(ctx, { code: 'SVC', name: 'Svc' })).resolves.toMatchObject({ id: 's1' });
  });
});

describe('service.service — update/get/delete', () => {
  it('update throws NotFound when missing', async () => {
    vi.mocked(repo.findById).mockResolvedValue(null);
    await expect(updateServiceService(ctx, 'x', { name: 'N' })).rejects.toBeInstanceOf(NotFoundError);
  });
  it('get returns row', async () => {
    vi.mocked(repo.findById).mockResolvedValue(fakeService);
    await expect(getServiceService(ctx, 's1')).resolves.toMatchObject({ code: 'SVC' });
  });
  it('delete soft-deletes when found', async () => {
    vi.mocked(repo.findById).mockResolvedValue(fakeService);
    vi.mocked(repo.softDelete).mockResolvedValue({ ...fakeService, softDelete: true });
    await deleteServiceService(ctx, 's1');
    expect(repo.softDelete).toHaveBeenCalledWith(expect.anything(), 's1');
  });
});
