---
paths:
  - "apps/web/prisma/**/*"
  - "apps/web/src/server/repositories/**/*.ts"
  - "apps/web/src/server/prisma.ts"
---

# Prisma Rules

## Client

- Single `PrismaClient` instance per process: `apps/web/src/server/prisma.ts`.
- Hot-reload guard for dev:
  ```typescript
  const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };
  export const prisma = globalForPrisma.prisma ?? new PrismaClient({ log: ['warn', 'error'] });
  if (process.env.NODE_ENV !== 'production') globalForPrisma.prisma = prisma;
  ```

## Migrations

- One migration per logical change. Name it descriptively: `rename_students_to_beneficiary`, `drop_legacy_modules`.
- Review generated SQL before applying — especially renames, drops, and `down` migrations.
- For renames, use `@@map` ALONGSIDE explicit SQL in the migration to preserve data.
- Never edit applied migrations. Create a new one.

## Conventions

- Snake_case in DB (`@map("first_name")`), camelCase in TS.
- IDs: `uuid` strings, `@db.VarChar(50)`, `@default(uuid())`.
- Timestamps: `createdAt DateTime @default(now()) @map("created_at") @db.Timestamp(0)`.
- Soft delete: `softDelete: Boolean? @default(false) @map("soft_delete")`. Repositories must filter `softDelete: false` by default.
- `updatedAt: Float` (epoch ms, legacy convention) — keep as-is.
- `objectField: Json?` — escape hatch, prefer typed columns for new fields.

## Repositories

- One file per model: `repositories/beneficiary.repository.ts`.
- Export pure functions taking `PrismaClient` first:
  ```typescript
  export async function findById(prisma: PrismaClient, id: string) { ... }
  ```
- Centralize complex `where`/`include` patterns here.
- Filter `softDelete: false` by default; expose `includeDeleted` arg if needed.

## Transactions

- Use `prisma.$transaction(async (tx) => { ... })` for multi-write.
- Pass `tx` to repository functions, not `prisma`.

## Performance

- Add `@@index` on every column used in a `where` filter from `getMany`.
- Use `select: {}` to avoid over-fetching.
- For pagination, prefer cursor-based on `id` over offset for large tables.

## Seeds

- `apps/web/prisma/seed.ts` is the entry point.
- Idempotent: re-running must not duplicate.
- Loaded by Phase: in dev, `pnpm db:seed --phase=2` seeds only what Phase 2 needs.
