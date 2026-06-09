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
import { fileURLToPath } from 'node:url';
import bcrypt from 'bcryptjs';
import { PrismaClient } from '@prisma/client';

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

async function seedUsers(passwordHash: string): Promise<void> {
  for (const role of SEEDED_USERS) {
    await prisma.user.upsert({
      where: { id: userId(role) },
      update: {
        email: `${role}@example.com`,
        username: `seed_${role}`,
        firstName: ROLE_LABEL[role],
        lastName: 'Seed',
        emailVerified: true,
        status: 'active',
        softDelete: false,
        password: passwordHash,
        updatedAt: Date.now(),
      },
      create: {
        id: userId(role),
        email: `${role}@example.com`,
        username: `seed_${role}`,
        password: passwordHash,
        firstName: ROLE_LABEL[role],
        lastName: 'Seed',
        emailVerified: true,
        status: 'active',
        softDelete: false,
        passkeyRecoveryCodesHash: [],
        updatedAt: Date.now(),
      },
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
    console.log(`    - ${r}@example.com / ${SHARED_PASSWORD}`);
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
