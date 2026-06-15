import type { RequestContext } from '../http/context';
import { ConflictError, ForbiddenError, NotFoundError } from '../http/errors';
import { enforce } from '../auth/acl';
import { ROLES, isSuperAdmin } from '@ga10/shared';
import { createListService } from './_list/create-list-service';
import type { UserListQuery } from '../http/schemas/admin-user';
import {
  listUsers,
  findUserById,
  updateUserFields,
  softDeleteUser,
  addRoleToUser,
  removeRoleFromUser,
  addOfficeToUser,
  removeOfficeFromUser,
  listRoles,
  createUserDirect,
  listCasbinUserPolicies,
  upsertCasbinUserPolicies,
  type AdminUserListParams,
  type AdminUserRow,
  type UserPolicy,
} from '../repositories/admin-user.repository';
import { existsByEmail } from '../repositories/user.repository';
import { findOfficeById } from '../repositories/office.repository';
import bcrypt from 'bcryptjs';

async function requireUserAdmin(ctx: RequestContext): Promise<void> {
  const roles = ctx.user?.roles ?? [];
  if (!(await enforce(roles, 'user:*', 'admin'))) throw new ForbiddenError('forbidden');
}

async function requireUserWrite(ctx: RequestContext): Promise<void> {
  const roles = ctx.user?.roles ?? [];
  if (!(await enforce(roles, 'user:*', 'write'))) throw new ForbiddenError('forbidden');
}

async function requireUserRead(ctx: RequestContext): Promise<void> {
  const roles = ctx.user?.roles ?? [];
  if (!(await enforce(roles, 'user:*', 'read'))) throw new ForbiddenError('forbidden');
}

/**
 * List users. Built from the shared list-service factory: ACL enforce
 * (`user:*` read) → buildParams → repository keyset list. No office scope
 * (admin-only module) and no cache, matching the prior hand-rolled semantics.
 */
export const listUsersService = createListService<UserListQuery, AdminUserRow, AdminUserListParams>({
  resource: 'user:*',
  action: 'read',
  buildParams: ({ query, sort, filterGroups }) => ({
    cursor: query.cursor,
    limit: query.limit,
    sort,
    filterGroups,
    filters: {
      search: query.search,
      status: query.status,
    },
  }),
  repoList: listUsers,
});

export async function getUserService(
  ctx: RequestContext,
  id: string,
): Promise<AdminUserRow> {
  await requireUserRead(ctx);
  const user = await findUserById(ctx.prisma, id);
  if (!user) throw new NotFoundError('user_not_found');
  return user;
}

export async function updateUserService(
  ctx: RequestContext,
  id: string,
  data: { firstName?: string; lastName?: string; email?: string; status?: string },
): Promise<AdminUserRow> {
  await requireUserWrite(ctx);
  const existing = await findUserById(ctx.prisma, id);
  if (!existing) throw new NotFoundError('user_not_found');
  await updateUserFields(ctx.prisma, id, data);
  const updated = await findUserById(ctx.prisma, id);
  if (!updated) throw new NotFoundError('user_not_found');
  return updated;
}

export async function deactivateUserService(ctx: RequestContext, id: string): Promise<void> {
  await requireUserAdmin(ctx);
  const existing = await findUserById(ctx.prisma, id);
  if (!existing) throw new NotFoundError('user_not_found');
  if (ctx.user?.id === id) throw new ForbiddenError('cannot_deactivate_self');
  await softDeleteUser(ctx.prisma, id);
}

export async function assignRoleService(
  ctx: RequestContext,
  userId: string,
  roleId: string,
): Promise<AdminUserRow> {
  await requireUserAdmin(ctx);
  const user = await findUserById(ctx.prisma, userId);
  if (!user) throw new NotFoundError('user_not_found');
  const roles = await listRoles(ctx.prisma);
  if (!roles.find((r) => r.id === roleId)) throw new NotFoundError('role_not_found');
  await addRoleToUser(ctx.prisma, userId, roleId);
  ctx.redis.publish('acl:reload', '1').catch((err) =>
    ctx.logger.warn({ err, userId }, 'acl:reload publish failed'),
  );
  const updated = await findUserById(ctx.prisma, userId);
  // biome-ignore lint/style/noNonNullAssertion: user found above; addRoleToUser does not delete it
  return updated!;
}

export async function removeRoleService(
  ctx: RequestContext,
  userId: string,
  roleId: string,
): Promise<void> {
  await requireUserAdmin(ctx);
  const user = await findUserById(ctx.prisma, userId);
  if (!user) throw new NotFoundError('user_not_found');
  await removeRoleFromUser(ctx.prisma, userId, roleId);
  ctx.redis.publish('acl:reload', '1').catch((err) =>
    ctx.logger.warn({ err, userId }, 'acl:reload publish failed'),
  );
}

export async function assignOfficeService(
  ctx: RequestContext,
  userId: string,
  officeId: string,
): Promise<AdminUserRow> {
  await requireUserWrite(ctx);
  const user = await findUserById(ctx.prisma, userId);
  if (!user) throw new NotFoundError('user_not_found');
  await addOfficeToUser(ctx.prisma, userId, officeId);
  const updated = await findUserById(ctx.prisma, userId);
  // biome-ignore lint/style/noNonNullAssertion: user found above; addOfficeToUser does not delete it
  return updated!;
}

export async function removeOfficeService(
  ctx: RequestContext,
  userId: string,
  officeId: string,
): Promise<void> {
  await requireUserWrite(ctx);
  const user = await findUserById(ctx.prisma, userId);
  if (!user) throw new NotFoundError('user_not_found');
  await removeOfficeFromUser(ctx.prisma, userId, officeId);
}

export async function listRolesService(
  ctx: RequestContext,
): Promise<{ id: string; name: string }[]> {
  await requireUserRead(ctx);
  return listRoles(ctx.prisma);
}

export async function bulkAdminUserService(
  ctx: RequestContext,
  input: import('../http/schemas/admin-user').BulkAdminUserInput,
): Promise<{ affected: number }> {
  await requireUserAdmin(ctx);
  // Cannot deactivate yourself in a bulk operation
  if (ctx.user?.id && input.ids.includes(ctx.user.id)) {
    throw new ForbiddenError('cannot_deactivate_self');
  }

  switch (input.type) {
    case 'deactivate':
      await ctx.prisma.user.updateMany({
        where: { id: { in: input.ids } },
        data: { softDelete: true, status: 'inactive' },
      });
      break;
    case 'activate':
      await ctx.prisma.user.updateMany({
        where: { id: { in: input.ids } },
        data: { softDelete: false, status: 'active' },
      });
      break;
  }

  return { affected: input.ids.length };
}

// ── Feature 1: direct user creation ──────────────────────────────────────────

/** Admin creates a user immediately without an email invitation. */
export async function createUserDirectService(
  ctx: RequestContext,
  data: import('../http/schemas/admin-user').DirectUserCreateInput,
): Promise<AdminUserRow> {
  await requireUserAdmin(ctx);

  // Block assigning superadmin unless the actor is superadmin themselves.
  const actorRoles = ctx.user?.roles ?? [];
  if (!isSuperAdmin(actorRoles) && data.roleIds.length > 0) {
    const allRoles = await listRoles(ctx.prisma);
    const superadminRole = allRoles.find((r) => r.name === ROLES.SUPER_ADMIN);
    if (superadminRole && data.roleIds.includes(superadminRole.id)) {
      throw new ForbiddenError('cannot_assign_superadmin');
    }
  }

  if (await existsByEmail(ctx.prisma, data.email)) {
    throw new ConflictError('email_already_registered');
  }

  // Validate role IDs
  if (data.roleIds.length > 0) {
    const allRoles = await listRoles(ctx.prisma);
    for (const roleId of data.roleIds) {
      if (!allRoles.find((r) => r.id === roleId)) throw new NotFoundError('role_not_found');
    }
  }

  // Validate office IDs
  if (data.officeIds.length > 0) {
    for (const officeId of data.officeIds) {
      const office = await findOfficeById(ctx.prisma, officeId);
      if (!office) throw new NotFoundError('office_not_found');
    }
  }

  const hashedPassword = await bcrypt.hash(data.password, 12);

  const user = await createUserDirect(ctx.prisma, {
    email: data.email,
    hashedPassword,
    firstName: data.firstName,
    lastName: data.lastName,
    roleIds: data.roleIds,
    officeIds: data.officeIds,
  });

  // Trigger ACL reload if roles were assigned
  if (data.roleIds.length > 0) {
    ctx.redis.publish('acl:reload', '1').catch((err) =>
      ctx.logger.warn({ err, userId: user.id }, 'acl:reload publish failed'),
    );
  }

  ctx.logger.info({ userId: user.id, email: data.email, actorId: ctx.user?.id }, 'user.direct_create');
  return user;
}

// ── Feature 2: per-user custom permissions ─────────────────────────────────

export async function getUserPermissionsService(
  ctx: RequestContext,
  userId: string,
): Promise<UserPolicy[]> {
  await requireUserAdmin(ctx);
  const user = await findUserById(ctx.prisma, userId);
  if (!user) throw new NotFoundError('user_not_found');
  return listCasbinUserPolicies(ctx.prisma, userId);
}

export async function updateUserPermissionsService(
  ctx: RequestContext,
  userId: string,
  data: import('../http/schemas/admin-user').UserPermissionsUpdateInput,
): Promise<UserPolicy[]> {
  await requireUserAdmin(ctx);

  const user = await findUserById(ctx.prisma, userId);
  if (!user) throw new NotFoundError('user_not_found');

  // Prevent granting or denying superadmin-only resources to a non-superadmin target.
  // Admins cannot escalate themselves via per-user grants either.
  const actorRoles = ctx.user?.roles ?? [];
  if (!isSuperAdmin(actorRoles)) {
    const escalations = data.permissions.filter(
      (p) => p.effect !== 'none' && p.resource === '*' && p.action === '*',
    );
    if (escalations.length > 0) throw new ForbiddenError('cannot_grant_superadmin_scope');
  }

  await upsertCasbinUserPolicies(ctx.prisma, userId, data.permissions);

  // Invalidate in-memory ACL enforcer
  ctx.redis.publish('acl:reload', '1').catch((err) =>
    ctx.logger.warn({ err, userId }, 'acl:reload publish failed (permissions update)'),
  );

  ctx.logger.info({ userId, actorId: ctx.user?.id, count: data.permissions.length }, 'user.permissions_updated');
  return listCasbinUserPolicies(ctx.prisma, userId);
}
