# seed-users-roles.ts — Seeded role users

A focused seed that populates **users + roles + role mappings + their office
membership** only. It does **not** touch the rest of the demo data (offices,
DMS, forms, libraries, beneficiaries, etc.) so it can run in isolation when
you want to exercise the access-control matrix without rebuilding the rest of
the dev DB.

> Run: `pnpm --filter @ga10/web db:seed:users-roles`
>
> The script is idempotent: every row is upserted by a stable id (`seed-ur-…`,
> `seed-role-…`, `seed-rm-…`, `seed-uo-…`).

## Why only 5 users

With 7 canonical roles there are 127 non-empty subsets — but most of them are
redundant for access testing. A user with roles A+B has the **union** of
those roles' permissions, so what matters is which **edges** you can probe.
Five carefully chosen singletons cover every interesting boundary:

| # | User | Boundary it exercises |
|---|---|---|
| 1 | `super_admin@example.com` | Wildcard `*`. Nothing should reject this user. |
| 2 | `admin@example.com` | Office-scoped admin. Typical day-to-day operations. |
| 3 | `editor@example.com` | Non-admin writer. Verifies `delete`/`admin` are rejected while `write` is allowed. |
| 4 | `viewer@example.com` | Read-only. Verifies every `write`/`delete`/`admin` is rejected. |
| 5 | `beneficiary@example.com` | Portal audience. Verifies the cross-audience guard (staff endpoints reject portal tokens and vice versa). |

### Roles not covered (and how to cover them if you need to)

| Role | What it tests | How to test without seeding a new user |
|---|---|---|
| `auditor` | Read on `audit:read` and `beneficiary:*` (read-only). | Use `viewer` for read coverage; the only `auditor`-only policy (`audit:read`) is also granted to `admin`. |
| `developer` | `admin`-equivalent rights **only** on the translations module. | The translations module is admin-gated, so use `admin` to verify. If you need a user that *can* publish translations but *cannot* administer the rest, add a `developer@example.com` user to `SEEDED_USERS` in the seed script. |
| Combinations (2+ roles) | Union of two read-only roles in distinct audiences (e.g. `auditor` + `beneficiary`). | If you actually need to test the multi-role JWT claim path end-to-end, add a 6th user. The Casbin layer is unit-tested independently — see `apps/web/src/server/auth/`. |

## Conventions

| Field | Convention |
|---|---|
| `email` | `<role>@example.com`. |
| `username` | `seed_<role>` (prefixed to never collide with hand-rolled usernames such as the canonical `admin` user). |
| `password` | `sample` for every seeded user (bcrypt cost 12). |
| `firstName` | Human label, e.g. `Super Admin`, `Beneficiary`. |
| `lastName` | `Seed`. |
| Office | All seeded users are members of HQ (`seed-office-hq-…`). |
| Status | `active`, `emailVerified: true`, `softDelete: false`. |
| IDs | `seed-ur-<role>`, `seed-role-<role>`, `seed-rm-<role>`, `seed-uo-<role>`. |

## What it does not seed

- `casbin_rule` rows — the policy rules themselves are owned by the full
  `pnpm db:seed` script (`seedCasbinPolicies`). Run that once first if you
  want a clean dev DB.
- `form_definition`, `dms`, `library`, `beneficiary`, `address_book`, etc.
  This is by design: the goal is to isolate user/role/permission seeding.

## How to use

### Local DB (Docker compose)

```bash
docker compose up -d
pnpm --filter @ga10/web db:seed             # one-time: canonical policies + admin
pnpm --filter @ga10/web db:seed:users-roles # 5 role users
```

### Verify it ran

```bash
pnpm --filter @ga10/web exec dotenv -e ../../.env -- tsx -e \
  "import { PrismaClient } from '@prisma/client'; const p = new PrismaClient(); \
   const users = await p.user.count({ where: { id: { startsWith: 'seed-ur-' } } }); \
   const roles = await p.role.count({ where: { id: { startsWith: 'seed-role-' } } }); \
   const maps  = await p.role_mapping.count({ where: { id: { startsWith: 'seed-rm-' } } }); \
   const uos   = await p.user_office.count({ where: { id: { startsWith: 'seed-uo-' } } }); \
   console.log({ users, roles, maps, uos });"
```

Expected: `{ users: 5, roles: 5, maps: 5, uos: 5 }`.

## Seeded users

All 5 share the password `sample` and live in the HQ office.

| # | Email | Username | Role |
|---|---|---|---|
| 1 | `super_admin@example.com` | `seed_super_admin` | `super_admin` |
| 2 | `admin@example.com` | `seed_admin` | `admin` |
| 3 | `editor@example.com` | `seed_editor` | `editor` |
| 4 | `viewer@example.com` | `seed_viewer` | `viewer` |
| 5 | `beneficiary@example.com` | `seed_beneficiary` | `beneficiary` |

## Quick reference — what each role grants

The summary below mirrors the Casbin policies in `seed.ts`. It is **not** a
substitute for the policy source — re-read `seed.ts` if you change anything.

| Role | Highlights |
|---|---|
| `super_admin` | Wildcard `*` over every object and every action. |
| `admin` | Office-scoped admin: beneficiaries, catalogs, DMS, library, address-book, alerts, consent, reports, audit, feature toggles, MCP, AI, bug-reports, i18n, translations, form-engine authoring/publish. |
| `editor` | Write on beneficiary (incl. delete), dms, library, address-book, consent, reports; read on ai; write on mcp:generate-key. |
| `viewer` | Read on beneficiary, catalog, dms, library, address-book, report, ai:semantic-search; write on user:self. |
| `beneficiary` | Portal-only: user:self write, beneficiary:self read, consent:self write, library:assigned read. |

## Re-running / cleanup

The script upserts. To wipe just the role-combination users (keeping the
canonical `admin@ga10.local`):

```sql
DELETE FROM user_office     WHERE id LIKE 'seed-uo-%';
DELETE FROM role_mapping    WHERE id LIKE 'seed-rm-%';
DELETE FROM "user"          WHERE id LIKE 'seed-ur-%';
DELETE FROM role            WHERE id IN (
  'seed-role-super_admin', 'seed-role-admin', 'seed-role-editor',
  'seed-role-viewer', 'seed-role-auditor', 'seed-role-beneficiary',
  'seed-role-developer'
);
-- (admin and viewer are also managed by the main seed; the rows above are
--  the ones this script owns.)
```
