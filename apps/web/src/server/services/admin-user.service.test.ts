import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as acl from '../auth/acl';
import * as repo from '../repositories/admin-user.repository';

vi.mock('../auth/acl', () => ({ enforce: vi.fn() }));

vi.mock('../repositories/admin-user.repository', () => ({
  listUsers: vi.fn(),
  findUserById: vi.fn(),
  updateUserFields: vi.fn(),
  softDeleteUser: vi.fn(),
  addRoleToUser: vi.fn(),
  removeRoleFromUser: vi.fn(),
  addOfficeToUser: vi.fn(),
  removeOfficeFromUser: vi.fn(),
  listRoles: vi.fn(),
}));

import {
  listUsersService,
  getUserService,
  updateUserService,
  deactivateUserService,
  assignRoleService,
  removeRoleService,
  assignOfficeService,
  removeOfficeService,
  listRolesService,
} from './admin-user.service';
import { ForbiddenError, NotFoundError } from '../http/errors';

const ctx = {
  requestId: 'r1',
  ip: '127.0.0.1',
  prisma: {} as never,
  prismaReplica: null,
  redis: {} as never,
  qc: {} as never,
  logger: { info: vi.fn(), error: vi.fn(), child: () => ({ info: vi.fn() }) } as never,
  user: { id: 'me', email: 'me@test.com', roles: ['admin'], officeIds: [] },
};

const fakeUser = {
  id: 'u1',
  firstName: 'Ana',
  lastName: 'García',
  email: 'ana@test.com',
  username: null,
  status: 'active',
  softDelete: false,
  createdAt: new Date(),
  emailVerified: false,
  roles: [],
  offices: [],
} as unknown as import('../repositories/admin-user.repository').AdminUserRow;

beforeEach(() => {
  vi.mocked(acl.enforce).mockReset();
  for (const fn of Object.values(repo)) {
    if (typeof fn === 'function') vi.mocked(fn as ReturnType<typeof vi.fn>).mockReset();
  }
});

describe('admin-user — read ACL', () => {
  it('listUsersService throws ForbiddenError when read denied', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(false);
    await expect(listUsersService(ctx, { limit: 20 })).rejects.toBeInstanceOf(ForbiddenError);
  });

  it('listUsersService returns users when permitted', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(true);
    vi.mocked(repo.listUsers).mockResolvedValue({ rows: [fakeUser], nextCursor: undefined, total: 1 } as never);
    const result = await listUsersService(ctx, { limit: 20 });
    expect(result.rows).toHaveLength(1);
  });

  it('getUserService throws NotFoundError when user not found', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(true);
    vi.mocked(repo.findUserById).mockResolvedValue(null);
    await expect(getUserService(ctx, 'missing')).rejects.toBeInstanceOf(NotFoundError);
  });

  it('getUserService returns user when found', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(true);
    vi.mocked(repo.findUserById).mockResolvedValue(fakeUser);
    await expect(getUserService(ctx, 'u1')).resolves.toMatchObject({ id: 'u1' });
  });
});

describe('admin-user — write ACL', () => {
  it('updateUserService throws ForbiddenError when write denied', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(false);
    await expect(updateUserService(ctx, 'u1', {})).rejects.toBeInstanceOf(ForbiddenError);
  });

  it('updateUserService throws NotFoundError when user not found', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(true);
    vi.mocked(repo.findUserById).mockResolvedValue(null);
    await expect(updateUserService(ctx, 'missing', {})).rejects.toBeInstanceOf(NotFoundError);
  });
});

describe('admin-user — deactivate', () => {
  it('throws ForbiddenError when admin denied', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(false);
    await expect(deactivateUserService(ctx, 'u1')).rejects.toBeInstanceOf(ForbiddenError);
  });

  it('throws ForbiddenError when trying to deactivate self', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(true);
    vi.mocked(repo.findUserById).mockResolvedValue(fakeUser);
    // ctx.user.id === 'me', deactivating 'me' should throw
    await expect(deactivateUserService(ctx, 'me')).rejects.toBeInstanceOf(ForbiddenError);
  });

  it('soft-deletes when permitted and not self', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(true);
    vi.mocked(repo.findUserById).mockResolvedValue(fakeUser);
    vi.mocked(repo.softDeleteUser).mockResolvedValue(undefined);
    await expect(deactivateUserService(ctx, 'u1')).resolves.toBeUndefined();
  });
});

describe('admin-user — roles / offices', () => {
  it('assignRoleService throws ForbiddenError when admin denied', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(false);
    await expect(assignRoleService(ctx, 'u1', 'role1')).rejects.toBeInstanceOf(ForbiddenError);
  });

  it('removeRoleService throws ForbiddenError when admin denied', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(false);
    await expect(removeRoleService(ctx, 'u1', 'role1')).rejects.toBeInstanceOf(ForbiddenError);
  });

  it('assignOfficeService throws ForbiddenError when admin denied', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(false);
    await expect(assignOfficeService(ctx, 'u1', 'o1')).rejects.toBeInstanceOf(ForbiddenError);
  });

  it('removeOfficeService throws ForbiddenError when admin denied', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(false);
    await expect(removeOfficeService(ctx, 'u1', 'o1')).rejects.toBeInstanceOf(ForbiddenError);
  });

  it('listRolesService throws ForbiddenError when read denied', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(false);
    await expect(listRolesService(ctx)).rejects.toBeInstanceOf(ForbiddenError);
  });

  it('listRolesService returns roles when permitted', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(true);
    vi.mocked(repo.listRoles).mockResolvedValue([{ id: 'r1', name: 'admin' }] as never);
    const result = await listRolesService(ctx);
    expect(result).toHaveLength(1);
  });
});
