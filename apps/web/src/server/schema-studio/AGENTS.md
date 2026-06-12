# AGENTS.md — apps/web/src/server/schema-studio

**SERVER-ONLY** — never imported from a `'use client'` file.

## Purpose

Pure, filesystem-free utilities for Schema Studio: the AST that describes a
schema change (`SchemaDiff`) and the generators that turn it into Prisma DSL,
migration SQL, and an inverse diff for undo. The stateful orchestration (LLM
call, writing files, running `prisma migrate`) lives in
`../services/schema-studio.service.ts`; this dir is just the data shapes +
string emitters so they can be unit-tested in isolation.

## Key files

- `diff-types.ts` — Zod schemas + inferred types: `prismaFieldSchema`,
  `prismaIndexSchema`, the op schemas (`addModel/addField/addIndex/
  dropModel/dropField/dropIndex`), `schemaDiffSchema`. Exports `isDestructive()`,
  `DESTRUCTIVE_OP_KINDS`, `DEFAULT_ID_FIELD`.
- `diff-apply.ts` — pure emitters: `emitModelBlock`, `emitSchemaAppend`
  (additive-only schema.prisma append), `emitMigrationSql`, `invertDiff`
  (additive-only undo), `migrationTimestamp`, `migrationFolderName`.
- `diff-apply.test.ts` — covers the emitters and inversion rules.

## What it talks to

- Consumed by `../services/schema-studio.service.ts` and the AI prompt builder
  `../ai/prompts/schema-studio-diff.ts`.
- Pairs with routes under `app/api/admin/schema-studio` and the
  `app/(dashboard)/admin/schema-studio` UI.

## Critical files

- `diff-apply.ts` — `emitSchemaAppend` / `invertDiff` handle ADDITIVE ops only;
  they refuse (or the service refuses) destructive ops since there is no data to
  restore. `emitMigrationSql` output is AUTO-GENERATED — review before applying.
