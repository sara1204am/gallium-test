---
description: Add a Prisma migration safely (schema change, rename, drop).
---

# Add Prisma Migration

## Inputs

- Change description (e.g. `add_translation_table`).
- Type: additive | rename | drop | data-fix.

## Steps

### Additive (safe)

1. Edit `apps/web/prisma/schema.prisma`.
2. `pnpm --filter @ga10/web prisma migrate dev --name <change>`.
3. Review SQL in `prisma/migrations/<ts>_<change>/migration.sql`.
4. Update seed if needed.
5. Commit migration files.

### Rename

1. Edit schema with `@@map("new_name")` AND keep old `@@map` temporarily? No — Prisma renames in one step but you must verify the generated SQL uses `ALTER TABLE ... RENAME TO ...` (not `DROP + CREATE`).
2. If Prisma proposes drop+create, EDIT the SQL by hand to use `ALTER TABLE ... RENAME TO ...`.
3. Repeat for renamed columns.
4. Test on a clone of prod data.

### Drop

1. Remove model from schema.
2. Generated migration may try to drop FKs first. Verify order.
3. Add a `pre-drop` data export step if data is irrecoverable.

### Data fix

1. Create empty migration: `pnpm prisma migrate dev --create-only --name fix_<topic>`.
2. Write the SQL by hand.
3. Apply.

## Rules

- `prisma.md`

## Validation

- `pnpm prisma migrate deploy` works on a clean staging DB seeded from prod snapshot.
- `pnpm db:reset && pnpm db:seed` succeeds.
- App boots and existing E2E pass.
