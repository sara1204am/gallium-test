import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as acl from '../auth/acl';
import * as repo from '../repositories/org-link.repository';

vi.mock('../auth/acl', () => ({ enforce: vi.fn() }));
vi.mock('../repositories/org-link.repository', () => ({
  findExisting: vi.fn(),
  nextSortOrder: vi.fn(),
  reactivate: vi.fn(),
  createLink: vi.fn(),
  findByParent: vi.fn(),
  toggle: vi.fn(),
  reorder: vi.fn(),
}));

import { attachCenterServiceService } from './org-link.service';
import { ConflictError, ForbiddenError } from '../http/errors';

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

beforeEach(() => {
  vi.mocked(acl.enforce).mockReset().mockResolvedValue(true);
  for (const fn of Object.values(repo)) {
    if (typeof fn === 'function') vi.mocked(fn as ReturnType<typeof vi.fn>).mockReset();
  }
});

describe('org-link — attach center↔service', () => {
  it('forbidden without write', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(false);
    await expect(attachCenterServiceService(ctx, 'c1', 's1')).rejects.toBeInstanceOf(ForbiddenError);
  });
  it('conflict when active link exists', async () => {
    vi.mocked(repo.findExisting).mockResolvedValue({ id: 'l1', softDelete: false, status: true, sortOrder: 0 });
    await expect(attachCenterServiceService(ctx, 'c1', 's1')).rejects.toBeInstanceOf(ConflictError);
  });
  it('reactivates a soft-deleted link', async () => {
    vi.mocked(repo.findExisting).mockResolvedValue({ id: 'l1', softDelete: true, status: false, sortOrder: 0 });
    vi.mocked(repo.reactivate).mockResolvedValue({ id: 'l1', softDelete: false, status: true, sortOrder: 0 });
    await attachCenterServiceService(ctx, 'c1', 's1');
    expect(repo.reactivate).toHaveBeenCalled();
    expect(repo.createLink).not.toHaveBeenCalled();
  });
  it('creates new link with next sortOrder', async () => {
    vi.mocked(repo.findExisting).mockResolvedValue(null);
    vi.mocked(repo.nextSortOrder).mockResolvedValue(3);
    vi.mocked(repo.createLink).mockResolvedValue({ id: 'l2', softDelete: false, status: true, sortOrder: 3 });
    await attachCenterServiceService(ctx, 'c1', 's1');
    expect(repo.createLink).toHaveBeenCalledWith(expect.anything(), expect.anything(), 'c1', 's1', 3);
  });
});
