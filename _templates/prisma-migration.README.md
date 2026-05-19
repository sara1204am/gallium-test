# Prisma Migration Template

When generating a migration, follow this checklist.

## 1. Edit `apps/web/prisma/schema.prisma`

Make the schema change.

## 2. Generate migration

```bash
pnpm --filter @ga10/web prisma migrate dev --name <descriptive_name>
```

Use `--create-only` if you need to hand-edit the SQL before applying:

```bash
pnpm --filter @ga10/web prisma migrate dev --name <name> --create-only
```

## 3. Review the generated SQL

Open `apps/web/prisma/migrations/<ts>_<name>/migration.sql`.

### Checklist

- [ ] No accidental `DROP TABLE` for renamed tables. Replace with `ALTER TABLE ... RENAME TO ...`.
- [ ] No `DROP COLUMN` followed by `ADD COLUMN` for renames. Replace with `ALTER TABLE ... RENAME COLUMN ...`.
- [ ] All FKs reference the correct (possibly renamed) tables.
- [ ] Indexes preserved.
- [ ] Default values explicit.
- [ ] For drops of in-use columns/tables, add a data export step in a separate prior migration.

## 4. Apply

```bash
pnpm --filter @ga10/web prisma migrate dev
```

For production:

```bash
pnpm --filter @ga10/web prisma migrate deploy
```

## 5. Update seeds

Edit `apps/web/prisma/seed.ts` if structure changed.

## 6. Test

```bash
pnpm db:reset && pnpm db:seed
pnpm --filter @ga10/web test
```
