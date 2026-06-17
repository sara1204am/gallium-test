import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as acl from '../auth/acl';
import * as repo from '../repositories/pathway.repository';

vi.mock('../auth/acl', () => ({ enforce: vi.fn() }));
vi.mock('../repositories/pathway.repository', () => ({
  checkCodeExists: vi.fn(),
  findById: vi.fn(),
  list: vi.fn(),
  create: vi.fn(),
  update: vi.fn(),
  softDelete: vi.fn(),
}));

import { createPathwayService, getPathwayService, deletePathwayService } from './pathway.service';
import { ConflictError, ForbiddenError, NotFoundError } from '../http/errors';

const ctx = {
  requestId: 'r1',
  ip: '1',
  prisma: {} as never,
  prismaReplica: null,
  redis: {} as never,
  qc: {} as never,
  logger: { info: vi.fn() } as never,
  user: { id: 'u1', email: 'a@b', roles: ['admin'], officeIds: [] },
} as never;

const fake = { id: 'p1', code: 'PW', name: 'Pathway' } as repo.PathwayRow;

beforeEach(() => {
  vi.mocked(acl.enforce).mockReset().mockResolvedValue(true);
  for (const fn of Object.values(repo)) {
    if (typeof fn === 'function') vi.mocked(fn as ReturnType<typeof vi.fn>).mockReset();
  }
});

describe('pathway.service', () => {
  it('create forbidden without write', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(false);
    await expect(createPathwayService(ctx, { code: 'PW', name: 'P' })).rejects.toBeInstanceOf(ForbiddenError);
  });
  it('create conflict on duplicate code', async () => {
    vi.mocked(repo.checkCodeExists).mockResolvedValue(true);
    await expect(createPathwayService(ctx, { code: 'PW', name: 'P' })).rejects.toBeInstanceOf(ConflictError);
  });
  it('create ok', async () => {
    vi.mocked(repo.checkCodeExists).mockResolvedValue(false);
    vi.mocked(repo.create).mockResolvedValue(fake);
    await expect(createPathwayService(ctx, { code: 'PW', name: 'P' })).resolves.toMatchObject({ id: 'p1' });
  });
  it('get throws NotFound when missing', async () => {
    vi.mocked(repo.findById).mockResolvedValue(null);
    await expect(getPathwayService(ctx, 'x')).rejects.toBeInstanceOf(NotFoundError);
  });
  it('delete soft-deletes when found', async () => {
    vi.mocked(repo.findById).mockResolvedValue(fake);
    vi.mocked(repo.softDelete).mockResolvedValue({ ...fake, softDelete: true } as never);
    await deletePathwayService(ctx, 'p1');
    expect(repo.softDelete).toHaveBeenCalledWith(expect.anything(), 'p1');
  });
});
