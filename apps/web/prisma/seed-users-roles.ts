// Tier 1 seed — users / roles / permissions / their relationships.
//
// Goal: enable end-to-end testing of the access-control matrix with a small,
// curated set of users that covers the **boundary cases** that actually
// distinguish behaviour. Each user holds exactly one canonical role, picked
// so that the most important edges are tested:
//
//   - super_admin: wildcard `*`. Nothing should reject this user.
//   - admin:       office-scoped admin. Typical day-to-day.
//   - editor:      non-admin writer. Verifies `delete`/`admin` are rejected.
//   - viewer:      read-only. Verifies every `write`/`delete`/`admin` is rejected.
//   - beneficiary: portal audience. Verifies the cross-audience guard
//                  (staff endpoints reject portal tokens and vice versa).
//
// What is *not* covered by these 5:
//   - auditor (read-only, audit + beneficiary) → subsumed by viewer for staff
//     reads; add an auditor user if you need a dedicated audit-log user.
//   - developer (translations admin only) → behaviour is identical to admin
//     for that module; use the admin user to verify.
//
// Idempotent: every row is upserted by a stable id so re-runs are no-ops.
// Safe to run on top of an existing DB.
//
// Run: `pnpm --filter @ga10/web db:seed:users-roles`
//   - Full table of generated users, see
//     `prisma/seed-users-roles.README.md` in this same directory.
//
// Stable seed IDs prefixed `seed-ur-` (user+role), `seed-role-` (role),
// `seed-rm-` (role_mapping) and `seed-uo-` (user_office) so re-runs upsert
// the same rows.
import { faker } from '@faker-js/faker';
import bcrypt from 'bcryptjs';
import { fileURLToPath } from 'node:url';
import { PrismaClient } from '@prisma/client';
import type { InputJsonValue } from '@prisma/client/runtime/library';

const prisma = new PrismaClient();

// ─── Constants ───────────────────────────────────────────────────────────────

const HQ_OFFICE_ID = 'seed-office-hq-00000000000000000';

const SHARED_PASSWORD = 'sample';
const SHARED_PASSWORD_HASH_PROMISE = bcrypt.hash(SHARED_PASSWORD, 12);

// Canonical role names the Casbin policies in `seed.ts` recognise. Used here
// as the email/username slug for the seeded user.
const SEEDED_USERS = [
  'super_admin',
  'admin',
  'editor',
  'viewer',
  'beneficiary',
  'auditor',
  'developer',
] as const;

type SeededRole = (typeof SEEDED_USERS)[number];

// Human-friendly label used in the seeded user's first/last name so the
// admin user list reads nicely without exposing the raw role slug.
const ROLE_LABEL: Record<SeededRole, string> = {
  super_admin: 'Super Admin',
  admin: 'Admin',
  editor: 'Editor',
  viewer: 'Viewer',
  beneficiary: 'Beneficiary',
  auditor: 'Auditor',
  developer: 'Developer',
};

// The canonical single sign-in user. `super_admin` (wildcard `*`) is THE user
// the login form prefills and that e2e/k6/docs default to, so its identity is
// overridden away from the `<role>@ga10.com` convention to a stable,
// brandable address. Its seed id (`seed-ur-super_admin`) is unchanged, so every
// reference through `UR.superAdmin` (dashboards, consent, presets) stays valid.
const IDENTITY_OVERRIDE: Partial<
  Record<SeededRole, { email: string; username: string }>
> = {
  super_admin: { email: 'superadmin@ga10.com', username: 'superadmin' },
};

// ─── ID helpers ──────────────────────────────────────────────────────────────

// `seed-ur-<role>` — fits VARCHAR(50) easily, stable per role.
const userId = (role: SeededRole): string => `seed-ur-${role}`;

// `seed-rm-<role>` — one role_mapping row per seeded user.
const roleMappingId = (role: SeededRole): string => `seed-rm-${role}`;

// `seed-uo-<role>` — one user_office row per seeded user, all on HQ.
const userOfficeId = (role: SeededRole): string => `seed-uo-${role}`;

// Stable role id — keeps the slug human-readable in the database browser.
const roleId = (name: string): string => `seed-role-${name}`;

// ─── Seeders ─────────────────────────────────────────────────────────────────

async function seedRoles(): Promise<Record<SeededRole, string>> {
  const idByName = {} as Record<SeededRole, string>;
  for (const name of SEEDED_USERS) {
    const id = roleId(name);
    idByName[name] = id;
    await prisma.role.upsert({
      where: { id },
      update: { name, status: true, softDelete: false, updatedAt: Date.now() },
      create: { id, name, status: true, softDelete: false, updatedAt: Date.now() },
    });
  }
  return idByName;
}

// Per-role random-data seed. faker is seeded once below so a re-run produces
// the same demo data (idempotency). The deterministic stream keeps every
// user column populated for E2E + screenshot demos.
function buildUserCreate(role: SeededRole, passwordHash: string) {
  // Vary the deterministic stream by role so each user has distinct values.
  faker.seed([20260618, role.charCodeAt(0)]);
  const firstName = ROLE_LABEL[role].split(' ')[0]!;
  const lastName = ROLE_LABEL[role].split(' ').slice(1).join(' ') || 'Seed';
  const override = IDENTITY_OVERRIDE[role];
  const email = override?.email ?? `${role}@ga10.com`;
  const username = override?.username ?? `seed_${role}`;
  return {
    id: userId(role),
    email,
    username,
    password: passwordHash,
    firstName,
    lastName,
    address: faker.location.streetAddress({ useFullAddress: true }),
    phone: faker.phone.number(),
    birthDate: faker.date.birthdate({ min: 25, max: 55, mode: 'age' }),
    // profileImage is treated as an object-storage KEY that the auth service
    // presigns; it only presigns real storage keys. Storing an EXTERNAL URL
    // here breaks avatars in prod, so leave it null and let the UI fall back to
    // initials/placeholder.
    profileImage: null,
    emailVerified: true,
    verificationToken: null,
    verificationTokenExpiresAt: null,
    status: 'active',
    softDelete: false,
    passkeyRecoveryCodesHash: [],
    passkeyRecoveryGeneratedAt: null,
    firstLoginCompletedAt: faker.date.recent({ days: 90, refDate: new Date() }),
    // passwordChangedAt=null so the session-invalidation watermark never
    // rejects a legitimate session issued with the seed credentials.
    passwordChangedAt: null,
    objectField: {
      locale: faker.helpers.arrayElement(['en', 'es', 'fr', 'de', 'pt', 'it']),
      timezone: faker.helpers.arrayElement([
        'America/New_York', 'Europe/Madrid', 'Europe/London',
        'Europe/Berlin', 'America/Los_Angeles', 'America/Sao_Paulo',
      ]),
      preferences: {
        theme: faker.helpers.arrayElement(['system', 'light', 'dark']),
        density: faker.helpers.arrayElement(['comfortable', 'compact']),
        notifications: { email: true, push: faker.datatype.boolean(0.5) },
      },
      mfaEnabled: faker.datatype.boolean(0.4),
      lastDevice: faker.helpers.arrayElement(['desktop', 'mobile', 'tablet']),
    } as InputJsonValue,
    updatedAt: Date.now(),
  };
}

async function seedUsers(passwordHash: string): Promise<void> {
  for (const role of SEEDED_USERS) {
    const create = buildUserCreate(role, passwordHash);
    await prisma.user.upsert({
      where: { id: userId(role) },
      // Re-sync every randomized column on re-run (faker is deterministic per
      // role, so values are stable).
      update: { ...create, updatedAt: Date.now() },
      create,
    });
  }
}

async function seedRoleMappings(
  roleIdByName: Record<SeededRole, string>,
): Promise<void> {
  for (const role of SEEDED_USERS) {
    await prisma.role_mapping.upsert({
      where: { id: roleMappingId(role) },
      update: { status: true, softDelete: false, updatedAt: Date.now() },
      create: {
        id: roleMappingId(role),
        roleId: roleIdByName[role],
        userId: userId(role),
        status: true,
        softDelete: false,
        updatedAt: Date.now(),
      },
    });
  }
}

async function seedUserOffices(): Promise<void> {
  for (const role of SEEDED_USERS) {
    await prisma.user_office.upsert({
      where: { id: userOfficeId(role) },
      update: { status: true, softDelete: false, updatedAt: Date.now() },
      create: {
        id: userOfficeId(role),
        userId: userId(role),
        officeId: HQ_OFFICE_ID,
        status: true,
        softDelete: false,
        updatedAt: Date.now(),
      },
    });
  }
}

// ─── Main ────────────────────────────────────────────────────────────────────

// Exported so the top-level seed (`prisma/seed.ts`) can run it as part of the
// full `pnpm db:seed`. Still runnable standalone via `pnpm db:seed:users-roles`.
export async function seedUsersRoles(): Promise<void> {
  const roleIdByName = await seedRoles();
  const passwordHash = await SHARED_PASSWORD_HASH_PROMISE;
  await seedUsers(passwordHash);
  await seedRoleMappings(roleIdByName);
  await seedUserOffices();

  console.log(`✓ Seeded ${SEEDED_USERS.length} users (one per canonical role)`);
  for (const r of SEEDED_USERS) {
    const email = IDENTITY_OVERRIDE[r]?.email ?? `${r}@ga10.com`;
    console.log(`    - ${email} / ${SHARED_PASSWORD}`);
  }
  console.log(`✓ Seeded ${SEEDED_USERS.length} roles`);
  console.log(`✓ Wired ${SEEDED_USERS.length} role_mapping rows`);
  console.log(`✓ All ${SEEDED_USERS.length} users assigned to HQ office (${HQ_OFFICE_ID})`);
}

// Run standalone only when this file is the entry point (db:seed:users-roles);
// stays a no-op side-effect when imported by seed.ts.
const invokedDirectly = !!process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1];
if (invokedDirectly) {
  seedUsersRoles()
    .catch((e) => {
      console.error('seed-users-roles failed:', e);
      process.exit(1);
    })
    .finally(() => prisma.$disconnect());
}
