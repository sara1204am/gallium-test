import type { PrismaClient } from '@prisma/client';
import type { PermissionEntry } from '../http/schemas/admin-user';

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

export async function listUsers(
  prisma: PrismaClient,
  opts: {
    cursor?: string;
    limit: number;
    search?: string;
    status?: string;
  },
): Promise<{ rows: AdminUserRow[]; nextCursor: string | null }> {
  const rows = await prisma.user.findMany({
    where: {
      softDelete: false,
      ...(opts.search
        ? {
            OR: [
              { email: { contains: opts.search, mode: 'insensitive' } },
              { firstName: { contains: opts.search, mode: 'insensitive' } },
              { lastName: { contains: opts.search, mode: 'insensitive' } },
              { username: { contains: opts.search, mode: 'insensitive' } },
            ],
          }
        : {}),
      ...(opts.status ? { status: opts.status } : {}),
    },
    select: DEFAULT_SELECT,
    orderBy: { createdAt: 'desc' },
    take: opts.limit + 1,
    ...(opts.cursor ? { cursor: { id: opts.cursor }, skip: 1 } : {}),
  });

  const hasMore = rows.length > opts.limit;
  const page = hasMore ? rows.slice(0, opts.limit) : rows;
  return {
    rows: page.map(toRow),
    nextCursor: hasMore ? (page[page.length - 1]?.id ?? null) : null,
  };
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
