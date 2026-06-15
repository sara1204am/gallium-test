import type { PrismaClient } from '@prisma/client';
import type { PermissionEntry } from '../http/schemas/admin-user';
import { combineWhere, listKeyset } from './_list/keyset';
import { translateFilterGroups } from './_list/filter-groups';
import type { FilterFieldConfig, FilterGroupDto, ListResult, SortFieldConfig } from './_list/types';

export interface AdminUserListParams {
  cursor?: string;
  limit?: number;
  sort?: { field: string; dir: 'asc' | 'desc' };
  filters?: {
    search?: string;
    status?: string;
  };
  /** Advanced FilterBuilder groups, translated server-side (toolkit). */
  filterGroups?: FilterGroupDto[];
}

// Sortable columns (scalars only). Relations (roles/offices) are many-to-many
// and not meaningfully sortable, so they are omitted.
export const USER_SORT_FIELDS: SortFieldConfig = {
  firstName: {},
  lastName: {},
  email: {},
  username: {},
  status: {},
  emailVerified: {},
  createdAt: { isDate: true },
};

// Filterable columns with their logical types (drives FilterBuilder + translation).
export const USER_FILTER_FIELDS: FilterFieldConfig = {
  firstName: { type: 'text' },
  lastName: { type: 'text' },
  email: { type: 'text' },
  username: { type: 'text' },
  status: { type: 'select' },
  emailVerified: { type: 'boolean' },
  createdAt: { type: 'date' },
};

const DEFAULT_SELECT = {
  id: true,
  email: true,
  username: true,
  firstName: true,
  lastName: true,
  status: true,
  emailVerified: true,
  createdAt: true,
  softDelete: true,
  roleMapping: {
    where: { softDelete: false },
    include: { role: { select: { id: true, name: true } } },
  },
  userOffice: {
    where: { softDelete: false },
    include: { office: { select: { id: true, code: true, name: true } } },
  },
} as const;

export type AdminUserRow = {
  id: string;
  email: string | null;
  username: string | null;
  firstName: string | null;
  lastName: string | null;
  status: string | null;
  emailVerified: boolean | null;
  createdAt: Date | null;
  roles: { id: string; name: string }[];
  offices: { id: string; code: string; name: string | null }[];
};

function toRow(raw: {
  id: string;
  email: string | null;
  username: string | null;
  firstName: string | null;
  lastName: string | null;
  status: string | null;
  emailVerified: boolean | null;
  createdAt: Date | null;
  roleMapping: { role: { id: string; name: string } | null; softDelete: boolean | null }[];
  userOffice: { office: { id: string; code: string; name: string | null } | null; softDelete: boolean | null }[];
}): AdminUserRow {
  return {
    id: raw.id,
    email: raw.email,
    username: raw.username,
    firstName: raw.firstName,
    lastName: raw.lastName,
    status: raw.status,
    emailVerified: raw.emailVerified,
    createdAt: raw.createdAt,
    roles: raw.roleMapping.flatMap((rm) => (rm.role ? [rm.role] : [])),
    offices: raw.userOffice.flatMap((uo) => (uo.office ? [uo.office] : [])),
  };
}

type RawUserRow = Parameters<typeof toRow>[0] & { id: string };

function buildWhere(filters: AdminUserListParams['filters'] = {}): Record<string, unknown> {
  const where: Record<string, unknown> = { softDelete: false };
  if (filters.status) where.status = filters.status;
  if (filters.search) {
    where.OR = [
      { email: { contains: filters.search, mode: 'insensitive' } },
      { firstName: { contains: filters.search, mode: 'insensitive' } },
      { lastName: { contains: filters.search, mode: 'insensitive' } },
      { username: { contains: filters.search, mode: 'insensitive' } },
    ];
  }
  return where;
}

export async function listUsers(
  prisma: PrismaClient,
  params: AdminUserListParams = {},
): Promise<ListResult<AdminUserRow>> {
  // Base where = simple filters AND any translated advanced filter groups.
  const baseWhere = combineWhere(
    buildWhere(params.filters),
    translateFilterGroups(params.filterGroups, USER_FILTER_FIELDS),
  );

  const page = await listKeyset<RawUserRow>({
    findMany: (args) =>
      prisma.user.findMany({
        where: args.where,
        select: DEFAULT_SELECT,
        orderBy: args.orderBy,
        take: args.take,
      }) as Promise<RawUserRow[]>,
    count: (where) => prisma.user.count({ where }),
    baseWhere,
    sort: params.sort,
    sortConfig: USER_SORT_FIELDS,
    defaultSortField: 'createdAt',
    cursor: params.cursor,
    limit: params.limit ?? 25,
  });

  return { rows: page.rows.map(toRow), nextCursor: page.nextCursor, total: page.total };
}

export async function findUserById(prisma: PrismaClient, id: string): Promise<AdminUserRow | null> {
  const raw = await prisma.user.findFirst({
    where: { id, softDelete: false },
    select: DEFAULT_SELECT,
  });
  return raw ? toRow(raw) : null;
}

export async function updateUserFields(
  prisma: PrismaClient,
  id: string,
  data: { firstName?: string; lastName?: string; status?: string; email?: string },
): Promise<void> {
  await prisma.user.update({
    where: { id },
    data: { ...data, updatedAt: Date.now() },
  });
}

export async function softDeleteUser(prisma: PrismaClient, id: string): Promise<void> {
  await prisma.user.update({
    where: { id },
    data: { softDelete: true, status: 'inactive', updatedAt: Date.now() },
  });
}

export async function addRoleToUser(
  prisma: PrismaClient,
  userId: string,
  roleId: string,
): Promise<void> {
  await prisma.role_mapping.upsert({
    where: { roleId_userId: { roleId, userId } },
    create: { roleId, userId, softDelete: false, status: true, updatedAt: Date.now() },
    update: { softDelete: false, status: true, updatedAt: Date.now() },
  });
}

export async function removeRoleFromUser(
  prisma: PrismaClient,
  userId: string,
  roleId: string,
): Promise<void> {
  await prisma.role_mapping.updateMany({
    where: { userId, roleId },
    data: { softDelete: true, updatedAt: Date.now() },
  });
}

export async function addOfficeToUser(
  prisma: PrismaClient,
  userId: string,
  officeId: string,
): Promise<void> {
  const existing = await prisma.user_office.findFirst({ where: { userId, officeId } });
  if (existing) {
    await prisma.user_office.update({
      where: { id: existing.id },
      data: { softDelete: false, status: true, updatedAt: Date.now() },
    });
  } else {
    await prisma.user_office.create({
      data: { userId, officeId, softDelete: false, status: true, updatedAt: Date.now() },
    });
  }
}

export async function removeOfficeFromUser(
  prisma: PrismaClient,
  userId: string,
  officeId: string,
): Promise<void> {
  await prisma.user_office.updateMany({
    where: { userId, officeId },
    data: { softDelete: true, updatedAt: Date.now() },
  });
}

export async function listRoles(prisma: PrismaClient): Promise<{ id: string; name: string }[]> {
  return prisma.role.findMany({
    where: { softDelete: false },
    select: { id: true, name: true },
    orderBy: { name: 'asc' },
  });
}

// ── Feature 1: direct user creation ──────────────────────────────────────────

export async function createUserDirect(
  prisma: PrismaClient,
  data: {
    email: string;
    hashedPassword: string;
    firstName: string;
    lastName: string;
    roleIds: string[];
    officeIds: string[];
  },
): Promise<AdminUserRow> {
  return prisma.$transaction(async (tx) => {
    const raw = await (tx as unknown as PrismaClient).user.create({
      data: {
        email: data.email,
        password: data.hashedPassword,
        firstName: data.firstName,
        lastName: data.lastName,
        status: 'active',
        emailVerified: false,
        // firstLoginCompletedAt stays null → triggers T1-A2 welcome wizard
        updatedAt: Date.now(),
      },
      select: DEFAULT_SELECT,
    });

    for (const roleId of data.roleIds) {
      await (tx as unknown as PrismaClient).role_mapping.upsert({
        where: { roleId_userId: { roleId, userId: raw.id } },
        create: { roleId, userId: raw.id, softDelete: false, status: true, updatedAt: Date.now() },
        update: { softDelete: false, status: true, updatedAt: Date.now() },
      });
    }

    for (const officeId of data.officeIds) {
      const existing = await (tx as unknown as PrismaClient).user_office.findFirst({
        where: { userId: raw.id, officeId },
      });
      if (existing) {
        await (tx as unknown as PrismaClient).user_office.update({
          where: { id: existing.id },
          data: { softDelete: false, status: true, updatedAt: Date.now() },
        });
      } else {
        await (tx as unknown as PrismaClient).user_office.create({
          data: { userId: raw.id, officeId, softDelete: false, status: true, updatedAt: Date.now() },
        });
      }
    }

    // Re-fetch with relations to build AdminUserRow
    const full = await (tx as unknown as PrismaClient).user.findFirstOrThrow({
      where: { id: raw.id },
      select: DEFAULT_SELECT,
    });
    return toRow(full);
  });
}

// ── Feature 2: per-user Casbin policy helpers ─────────────────────────────────

export type UserPolicy = {
  resource: string;
  action: string;
  effect: 'grant' | 'deny';
};

/** List all custom casbin rules for a single user (ptype='p' | 'p_deny'). */
export async function listCasbinUserPolicies(
  prisma: PrismaClient,
  userId: string,
): Promise<UserPolicy[]> {
  const sub = `user:${userId}`;
  const rows = await prisma.casbin_rule.findMany({
    where: {
      ptype: { in: ['p', 'p_deny'] },
      v0: sub,
    },
  });
  return rows.map((r) => ({
    resource: r.v1 ?? '',
    action: r.v2 ?? '',
    effect: r.ptype === 'p_deny' ? 'deny' : 'grant',
  }));
}

/**
 * Replace all per-user Casbin rules atomically.
 * - effect='grant' → ptype='p'
 * - effect='deny'  → ptype='p_deny'
 * - effect='none'  → delete any existing row for that resource+action
 */
export async function upsertCasbinUserPolicies(
  prisma: PrismaClient,
  userId: string,
  permissions: PermissionEntry[],
): Promise<void> {
  const sub = `user:${userId}`;

  await prisma.$transaction(async (tx) => {
    const txc = tx as unknown as PrismaClient;

    for (const p of permissions) {
      // Remove existing rows for this sub+resource+action regardless of ptype
      await txc.casbin_rule.deleteMany({
        where: {
          ptype: { in: ['p', 'p_deny'] },
          v0: sub,
          v1: p.resource,
          v2: p.action,
        },
      });

      if (p.effect !== 'none') {
        await txc.casbin_rule.create({
          data: {
            ptype: p.effect === 'deny' ? 'p_deny' : 'p',
            v0: sub,
            v1: p.resource,
            v2: p.action,
          },
        });
      }
    }
  });
}
