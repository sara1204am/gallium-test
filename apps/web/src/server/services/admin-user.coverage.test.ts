// Coverage companion to admin-user.service.test.ts — targets the exported
// functions / branches the .service.test.ts leaves uncovered:
//   - bulkAdminUserService (deactivate/activate + self-guard)
//   - createUserDirectService (superadmin guard, email conflict, role/office
//     validation, happy path)
//   - getUserPermissionsService / updateUserPermissionsService (escalation guard)
//   - assignRole/removeRole/assignOffice/removeOffice success paths
import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as acl from '../auth/acl';
import * as repo from '../repositories/admin-user.repository';
import * as userRepo from '../repositories/user.repository';
import * as officeRepo from '../repositories/office.repository';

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
  createUserDirect: vi.fn(),
  listCasbinUserPolicies: vi.fn(),
  upsertCasbinUserPolicies: vi.fn(),
}));

vi.mock('../repositories/user.repository', () => ({ existsByEmail: vi.fn() }));
vi.mock('../repositories/office.repository', () => ({ findOfficeById: vi.fn() }));

import {
  assignRoleService,
  removeRoleService,
  assignOfficeService,
  removeOfficeService,
  bulkAdminUserService,
  createUserDirectService,
  getUserPermissionsService,
  updateUserPermissionsService,
} from './admin-user.service';
import { ConflictError, ForbiddenError, NotFoundError } from '../http/errors';
import type { RequestContext } from '../http/context';
import type { BulkAdminUserInput, DirectUserCreateInput, UserPermissionsUpdateInput } from '../http/schemas/admin-user';

function makeCtx(roles: string[] = ['admin'], id = 'me') {
  return {
    requestId: 'r1',
    ip: '127.0.0.1',
    prisma: {
      user: { updateMany: vi.fn().mockResolvedValue({ count: 0 }) },
    } as unknown as RequestContext['prisma'] & { user: { updateMany: ReturnType<typeof vi.fn> } },
    prismaReplica: null,
    redis: { publish: vi.fn().mockResolvedValue(undefined) } as unknown as RequestContext['redis'] & { publish: ReturnType<typeof vi.fn> },
    qc: {} as never,
    logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), child: () => ({ info: vi.fn() }) } as never,
    user: { id, email: 'me@test.com', roles, officeIds: [] },
  };
}

const fakeUser = { id: 'u1', email: 'ana@test.com' } as unknown as repo.AdminUserRow;

beforeEach(() => {
  vi.mocked(acl.enforce).mockReset();
  for (const fn of Object.values(repo)) {
    if (typeof fn === 'function') vi.mocked(fn as ReturnType<typeof vi.fn>).mockReset();
  }
  vi.mocked(userRepo.existsByEmail).mockReset();
  vi.mocked(officeRepo.findOfficeById).mockReset();
});

describe('admin-user — assign/remove success paths + acl:reload', () => {
  it('assignRoleService adds the role, publishes acl:reload, returns the user', async () => {
    const ctx = makeCtx();
    vi.mocked(acl.enforce).mockResolvedValue(true);
    vi.mocked(repo.findUserById).mockResolvedValue(fakeUser);
    vi.mocked(repo.listRoles).mockResolvedValue([{ id: 'role1', name: 'editor' }] as never);
    vi.mocked(repo.addRoleToUser).mockResolvedValue(undefined as never);
    const result = await assignRoleService(ctx, 'u1', 'role1');
    expect(result).toMatchObject({ id: 'u1' });
    expect(repo.addRoleToUser).toHaveBeenCalledWith(ctx.prisma, 'u1', 'role1');
    expect(ctx.redis.publish).toHaveBeenCalledWith('acl:reload', '1');
  });

  it('assignRoleService throws NotFoundError when the role does not exist', async () => {
    const ctx = makeCtx();
    vi.mocked(acl.enforce).mockResolvedValue(true);
    vi.mocked(repo.findUserById).mockResolvedValue(fakeUser);
    vi.mocked(repo.listRoles).mockResolvedValue([{ id: 'other', name: 'x' }] as never);
    await expect(assignRoleService(ctx, 'u1', 'missing-role')).rejects.toMatchObject({
      constructor: NotFoundError,
      code: 'role_not_found',
    });
  });

  it('assignRoleService throws NotFoundError when the user is missing', async () => {
    const ctx = makeCtx();
    vi.mocked(acl.enforce).mockResolvedValue(true);
    vi.mocked(repo.findUserById).mockResolvedValue(null);
    await expect(assignRoleService(ctx, 'missing', 'role1')).rejects.toBeInstanceOf(NotFoundError);
  });

  it('removeRoleService removes + publishes acl:reload', async () => {
    const ctx = makeCtx();
    vi.mocked(acl.enforce).mockResolvedValue(true);
    vi.mocked(repo.findUserById).mockResolvedValue(fakeUser);
    vi.mocked(repo.removeRoleFromUser).mockResolvedValue(undefined as never);
    await expect(removeRoleService(ctx, 'u1', 'role1')).resolves.toBeUndefined();
    expect(repo.removeRoleFromUser).toHaveBeenCalledWith(ctx.prisma, 'u1', 'role1');
    expect(ctx.redis.publish).toHaveBeenCalledWith('acl:reload', '1');
  });

  it('removeRoleService throws NotFoundError when user missing', async () => {
    const ctx = makeCtx();
    vi.mocked(acl.enforce).mockResolvedValue(true);
    vi.mocked(repo.findUserById).mockResolvedValue(null);
    await expect(removeRoleService(ctx, 'missing', 'role1')).rejects.toBeInstanceOf(NotFoundError);
  });

  it('assignOfficeService adds the office and returns the user', async () => {
    const ctx = makeCtx();
    vi.mocked(acl.enforce).mockResolvedValue(true);
    vi.mocked(repo.findUserById).mockResolvedValue(fakeUser);
    vi.mocked(repo.addOfficeToUser).mockResolvedValue(undefined as never);
    await expect(assignOfficeService(ctx, 'u1', 'o1')).resolves.toMatchObject({ id: 'u1' });
    expect(repo.addOfficeToUser).toHaveBeenCalledWith(ctx.prisma, 'u1', 'o1');
  });

  it('assignOfficeService throws NotFoundError when user missing', async () => {
    const ctx = makeCtx();
    vi.mocked(acl.enforce).mockResolvedValue(true);
    vi.mocked(repo.findUserById).mockResolvedValue(null);
    await expect(assignOfficeService(ctx, 'missing', 'o1')).rejects.toBeInstanceOf(NotFoundError);
  });

  it('removeOfficeService removes the office link', async () => {
    const ctx = makeCtx();
    vi.mocked(acl.enforce).mockResolvedValue(true);
    vi.mocked(repo.findUserById).mockResolvedValue(fakeUser);
    vi.mocked(repo.removeOfficeFromUser).mockResolvedValue(undefined as never);
    await expect(removeOfficeService(ctx, 'u1', 'o1')).resolves.toBeUndefined();
    expect(repo.removeOfficeFromUser).toHaveBeenCalledWith(ctx.prisma, 'u1', 'o1');
  });

  it('removeOfficeService throws NotFoundError when user missing', async () => {
    const ctx = makeCtx();
    vi.mocked(acl.enforce).mockResolvedValue(true);
    vi.mocked(repo.findUserById).mockResolvedValue(null);
    await expect(removeOfficeService(ctx, 'missing', 'o1')).rejects.toBeInstanceOf(NotFoundError);
  });
});

describe('admin-user — bulkAdminUserService', () => {
  it('throws ForbiddenError when admin denied', async () => {
    const ctx = makeCtx();
    vi.mocked(acl.enforce).mockResolvedValue(false);
    await expect(
      bulkAdminUserService(ctx, { type: 'deactivate', ids: ['a'] } as BulkAdminUserInput),
    ).rejects.toBeInstanceOf(ForbiddenError);
  });

  it('throws cannot_deactivate_self when the actor is in the id set', async () => {
    const ctx = makeCtx(['admin'], 'me');
    vi.mocked(acl.enforce).mockResolvedValue(true);
    await expect(
      bulkAdminUserService(ctx, { type: 'deactivate', ids: ['me', 'u1'] } as BulkAdminUserInput),
    ).rejects.toMatchObject({ constructor: ForbiddenError, code: 'cannot_deactivate_self' });
  });

  it('deactivate updates many and reports the affected count', async () => {
    const ctx = makeCtx();
    vi.mocked(acl.enforce).mockResolvedValue(true);
    const result = await bulkAdminUserService(ctx, { type: 'deactivate', ids: ['u1', 'u2'] } as BulkAdminUserInput);
    expect(result).toEqual({ affected: 2 });
    expect(ctx.prisma.user.updateMany).toHaveBeenCalledWith({
      where: { id: { in: ['u1', 'u2'] } },
      data: { softDelete: true, status: 'inactive' },
    });
  });

  it('activate updates many with the active payload', async () => {
    const ctx = makeCtx();
    vi.mocked(acl.enforce).mockResolvedValue(true);
    const result = await bulkAdminUserService(ctx, { type: 'activate', ids: ['u1'] } as BulkAdminUserInput);
    expect(result).toEqual({ affected: 1 });
    expect(ctx.prisma.user.updateMany).toHaveBeenCalledWith({
      where: { id: { in: ['u1'] } },
      data: { softDelete: false, status: 'active' },
    });
  });
});

describe('admin-user — createUserDirectService', () => {
  const base: DirectUserCreateInput = {
    firstName: 'Ana',
    lastName: 'Ruiz',
    email: 'ana@test.com',
    password: 'Admin12345!@',
    roleIds: [],
    officeIds: [],
  };

  it('throws ForbiddenError when admin denied', async () => {
    const ctx = makeCtx();
    vi.mocked(acl.enforce).mockResolvedValue(false);
    await expect(createUserDirectService(ctx, base)).rejects.toBeInstanceOf(ForbiddenError);
  });

  it('blocks a non-superadmin from assigning the superadmin role', async () => {
    const ctx = makeCtx(['admin']); // not super_admin
    vi.mocked(acl.enforce).mockResolvedValue(true);
    vi.mocked(repo.listRoles).mockResolvedValue([{ id: 'sa-role', name: 'super_admin' }] as never);
    await expect(
      createUserDirectService(ctx, { ...base, roleIds: ['sa-role'] }),
    ).rejects.toMatchObject({ constructor: ForbiddenError, code: 'cannot_assign_superadmin' });
  });

  it('throws ConflictError when the email is already registered', async () => {
    const ctx = makeCtx();
    vi.mocked(acl.enforce).mockResolvedValue(true);
    vi.mocked(userRepo.existsByEmail).mockResolvedValue(true);
    await expect(createUserDirectService(ctx, base)).rejects.toMatchObject({
      constructor: ConflictError,
      code: 'email_already_registered',
    });
  });

  it('throws role_not_found when a supplied roleId is unknown', async () => {
    const ctx = makeCtx();
    vi.mocked(acl.enforce).mockResolvedValue(true);
    vi.mocked(userRepo.existsByEmail).mockResolvedValue(false);
    // listRoles called twice: superadmin-guard pass + validation pass.
    vi.mocked(repo.listRoles).mockResolvedValue([{ id: 'known', name: 'editor' }] as never);
    await expect(
      createUserDirectService(ctx, { ...base, roleIds: ['00000000-0000-0000-0000-000000000099'] }),
    ).rejects.toMatchObject({ code: 'role_not_found' });
  });

  it('throws office_not_found when a supplied officeId is unknown', async () => {
    const ctx = makeCtx();
    vi.mocked(acl.enforce).mockResolvedValue(true);
    vi.mocked(userRepo.existsByEmail).mockResolvedValue(false);
    vi.mocked(officeRepo.findOfficeById).mockResolvedValue(null);
    await expect(
      createUserDirectService(ctx, { ...base, officeIds: ['bad-office'] }),
    ).rejects.toMatchObject({ code: 'office_not_found' });
  });

  it('creates the user, hashes the password, publishes acl:reload when roles assigned', async () => {
    const ctx = makeCtx();
    vi.mocked(acl.enforce).mockResolvedValue(true);
    vi.mocked(userRepo.existsByEmail).mockResolvedValue(false);
    vi.mocked(repo.listRoles).mockResolvedValue([{ id: 'role1', name: 'editor' }] as never);
    vi.mocked(officeRepo.findOfficeById).mockResolvedValue({ id: 'o1' } as never);
    vi.mocked(repo.createUserDirect).mockResolvedValue({ id: 'new-user' } as never);
    const result = await createUserDirectService(ctx, {
      ...base,
      roleIds: ['role1'],
      officeIds: ['o1'],
    });
    expect(result).toMatchObject({ id: 'new-user' });
    // password must be hashed (not passed through in plaintext)
    const createArg = vi.mocked(repo.createUserDirect).mock.calls[0]?.[1] as { hashedPassword: string };
    expect(createArg.hashedPassword).not.toBe(base.password);
    expect(createArg.hashedPassword.startsWith('$2')).toBe(true);
    expect(ctx.redis.publish).toHaveBeenCalledWith('acl:reload', '1');
  });
});

describe('admin-user — permissions', () => {
  it('getUserPermissionsService throws ForbiddenError when admin denied', async () => {
    const ctx = makeCtx();
    vi.mocked(acl.enforce).mockResolvedValue(false);
    await expect(getUserPermissionsService(ctx, 'u1')).rejects.toBeInstanceOf(ForbiddenError);
  });

  it('getUserPermissionsService throws NotFoundError when user missing', async () => {
    const ctx = makeCtx();
    vi.mocked(acl.enforce).mockResolvedValue(true);
    vi.mocked(repo.findUserById).mockResolvedValue(null);
    await expect(getUserPermissionsService(ctx, 'missing')).rejects.toBeInstanceOf(NotFoundError);
  });

  it('getUserPermissionsService returns the policy list', async () => {
    const ctx = makeCtx();
    vi.mocked(acl.enforce).mockResolvedValue(true);
    vi.mocked(repo.findUserById).mockResolvedValue(fakeUser);
    vi.mocked(repo.listCasbinUserPolicies).mockResolvedValue([{ resource: 'x', action: 'read', effect: 'grant' }] as never);
    await expect(getUserPermissionsService(ctx, 'u1')).resolves.toHaveLength(1);
  });

  it('updateUserPermissionsService blocks a non-superadmin from granting *:* scope', async () => {
    const ctx = makeCtx(['admin']);
    vi.mocked(acl.enforce).mockResolvedValue(true);
    vi.mocked(repo.findUserById).mockResolvedValue(fakeUser);
    const data: UserPermissionsUpdateInput = {
      permissions: [{ resource: '*', action: '*', effect: 'grant' }],
    };
    await expect(updateUserPermissionsService(ctx, 'u1', data)).rejects.toMatchObject({
      constructor: ForbiddenError,
      code: 'cannot_grant_superadmin_scope',
    });
  });

  it('updateUserPermissionsService upserts + publishes acl:reload for a normal grant', async () => {
    const ctx = makeCtx(['admin']);
    vi.mocked(acl.enforce).mockResolvedValue(true);
    vi.mocked(repo.findUserById).mockResolvedValue(fakeUser);
    vi.mocked(repo.upsertCasbinUserPolicies).mockResolvedValue(undefined as never);
    vi.mocked(repo.listCasbinUserPolicies).mockResolvedValue([] as never);
    const data: UserPermissionsUpdateInput = {
      permissions: [{ resource: 'beneficiary:*', action: 'read', effect: 'grant' }],
    };
    await expect(updateUserPermissionsService(ctx, 'u1', data)).resolves.toEqual([]);
    expect(repo.upsertCasbinUserPolicies).toHaveBeenCalledWith(ctx.prisma, 'u1', data.permissions);
    expect(ctx.redis.publish).toHaveBeenCalledWith('acl:reload', '1');
  });

  it('updateUserPermissionsService throws NotFoundError when user missing', async () => {
    const ctx = makeCtx();
    vi.mocked(acl.enforce).mockResolvedValue(true);
    vi.mocked(repo.findUserById).mockResolvedValue(null);
    await expect(
      updateUserPermissionsService(ctx, 'missing', { permissions: [] }),
    ).rejects.toBeInstanceOf(NotFoundError);
  });
});
