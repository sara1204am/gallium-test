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
} as const;

// Staff consent is computed from the unified `consent_acceptance` table joined to
// the active staff agreement — there is no direct user relation, so finders
// augment the loaded row with this timestamp (NULL = not yet accepted).
async function staffConsentAcceptedAt(
  prisma: PrismaClient,
  userId: string,
): Promise<Date | null> {
  const row = await prisma.consent_acceptance.findFirst({
    where: {
      subjectType: 'user',
      subjectId: userId,
      agreement: { audience: 'staff', isActive: true },
    },
    orderBy: { acceptedAt: 'desc' },
    select: { acceptedAt: true },
  });
  return row?.acceptedAt ?? null;
}

// SECRET-BEARING — use only inside auth flows that genuinely need the hash.
export async function findByEmail(prisma: PrismaClient, email: string) {
  const user = await prisma.user.findFirst({
    where: { email, softDelete: false },
    include: includeAuthShape,
  });
  if (!user) return null;
  return { ...user, staffConsentAcceptedAt: await staffConsentAcceptedAt(prisma, user.id) };
}

// SECRET-BEARING — use only inside auth flows that genuinely need the hash.
export async function findById(prisma: PrismaClient, id: string) {
  const user = await prisma.user.findFirst({
    where: { id, softDelete: false },
    include: includeAuthShape,
  });
  if (!user) return null;
  return { ...user, staffConsentAcceptedAt: await staffConsentAcceptedAt(prisma, user.id) };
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
} as const;

// PUBLIC — safe to log, serialise, or return from non-auth endpoints.
export async function findByEmailSafe(prisma: PrismaClient, email: string) {
  const user = await prisma.user.findFirst({
    where: { email, softDelete: false },
    select: safeUserSelect,
  });
  if (!user) return null;
  return { ...user, staffConsentAcceptedAt: await staffConsentAcceptedAt(prisma, user.id) };
}

// PUBLIC — safe to log, serialise, or return from non-auth endpoints.
export async function findByIdSafe(prisma: PrismaClient, id: string) {
  const user = await prisma.user.findFirst({
    where: { id, softDelete: false },
    select: safeUserSelect,
  });
  if (!user) return null;
  return { ...user, staffConsentAcceptedAt: await staffConsentAcceptedAt(prisma, user.id) };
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
  const user = await prisma.user.create({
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
  // A freshly created user has accepted nothing yet.
  return { ...user, staffConsentAcceptedAt: null as Date | null };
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
