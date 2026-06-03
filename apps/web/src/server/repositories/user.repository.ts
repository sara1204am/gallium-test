// Prisma access for the `user` model.
//
// Two access tiers:
//   - `findByEmail` / `findById` — return the FULL row including the bcrypt
//     password hash and recovery-code hashes. Use ONLY from auth flows
//     (login, changePassword, password reset, passkey recovery).
//   - `findByEmailSafe` / `findByIdSafe` — apply DEFAULT_SELECT, which omits
//     password + passkeyRecoveryCodesHash. Use from every non-auth caller
//     (profile reads, admin views, anywhere the user object might be
//     serialised, logged, or returned).
//
// The auth-related include shape pulls role_mapping → role (for JWT roles
// claim) and user_office (for officeIds claim). Default-filters
// softDelete=false per .claude/rules/prisma.md.
import type { PrismaClient } from '@prisma/client';

const includeAuthShape = {
  roleMapping: {
    where: { softDelete: false },
    include: { role: { select: { id: true, name: true } } },
  },
  userOffice: {
    where: { softDelete: false },
    select: { id: true, officeId: true },
  },
  staffConsentAgreements: {
    orderBy: { acceptedAt: 'desc' as const },
    take: 1,
    select: { acceptedAt: true },
  },
} as const;

// SECRET-BEARING — use only inside auth flows that genuinely need the hash.
export async function findByEmail(prisma: PrismaClient, email: string) {
  return prisma.user.findFirst({
    where: { email, softDelete: false },
    include: includeAuthShape,
  });
}

// SECRET-BEARING — use only inside auth flows that genuinely need the hash.
export async function findById(prisma: PrismaClient, id: string) {
  return prisma.user.findFirst({
    where: { id, softDelete: false },
    include: includeAuthShape,
  });
}

// Explicit list of non-sensitive scalars + the auth-shape relations. Anything
// added to the `user` model that contains a secret (a hash, a token, a key)
// MUST stay out of this select.
const safeUserSelect = {
  id: true,
  email: true,
  username: true,
  firstName: true,
  lastName: true,
  address: true,
  phone: true,
  birthDate: true,
  profileImage: true,
  status: true,
  emailVerified: true,
  firstLoginCompletedAt: true,
  passwordChangedAt: true,
  createdAt: true,
  updatedAt: true,
  roleMapping: {
    where: { softDelete: false },
    include: { role: { select: { id: true, name: true } } },
  },
  userOffice: {
    where: { softDelete: false },
    select: { id: true, officeId: true },
  },
  staffConsentAgreements: {
    orderBy: { acceptedAt: 'desc' as const },
    take: 1,
    select: { acceptedAt: true },
  },
} as const;

// PUBLIC — safe to log, serialise, or return from non-auth endpoints.
export async function findByEmailSafe(prisma: PrismaClient, email: string) {
  return prisma.user.findFirst({
    where: { email, softDelete: false },
    select: safeUserSelect,
  });
}

// PUBLIC — safe to log, serialise, or return from non-auth endpoints.
export async function findByIdSafe(prisma: PrismaClient, id: string) {
  return prisma.user.findFirst({
    where: { id, softDelete: false },
    select: safeUserSelect,
  });
}

export type UserWithAuth = NonNullable<Awaited<ReturnType<typeof findByEmail>>>;

export async function existsByEmail(prisma: PrismaClient, email: string): Promise<boolean> {
  const count = await prisma.user.count({ where: { email, softDelete: false } });
  return count > 0;
}

export async function createUser(
  prisma: PrismaClient,
  data: { email: string; hashedPassword: string; firstName?: string; lastName?: string },
) {
  return prisma.user.create({
    data: {
      email: data.email,
      password: data.hashedPassword,
      firstName: data.firstName ?? null,
      lastName: data.lastName ?? null,
      status: 'active',
      emailVerified: false,
      updatedAt: Date.now(),
    },
    include: includeAuthShape,
  });
}

export async function updatePassword(
  prisma: PrismaClient,
  userId: string,
  hashedPassword: string,
): Promise<void> {
  await prisma.user.update({
    where: { id: userId },
    data: { password: hashedPassword, updatedAt: Date.now() },
  });
}

// Extract the roles[] / officeIds[] pair used in JWT claims.
export function extractAuthClaims(user: UserWithAuth): { roles: string[]; officeIds: string[] } {
  const roles = user.roleMapping
    .map((rm) => rm.role?.name)
    .filter((n): n is string => typeof n === 'string');
  const officeIds = user.userOffice
    .map((uo) => uo.officeId)
    .filter((id): id is string => typeof id === 'string');
  return { roles, officeIds };
}
