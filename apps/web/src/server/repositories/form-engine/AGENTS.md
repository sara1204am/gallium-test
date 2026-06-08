# AGENTS.md — Form Engine repositories

> Data-access layer for the rebuilt Form Engine. One repository per `fe_*`
> authoring model (plus shared UID + undo helpers). Services in
> `src/server/services/form-engine` call these; **Route Handlers never import a
> repository directly** — they go through the services.

## Structure

```
server/repositories/form-engine/
├── index.ts                 barrel — re-exports the full public surface
├── uid.ts                   8-hex UID (7 random nibbles + XOR checksum) + helpers
│                            (mintUniqueUid, collectUsedUids, ensure*Uids)
├── project.repository.ts    singleton project; active-component pointer
├── component.repository.ts  components (+ count decorations)
├── service.repository.ts    services + the N:N service↔form junction
├── workbench-form.repository.ts  central authoring entity (schema = FieldElement[])
├── catalog.repository.ts    project-scoped catalogs on the unified `catalog` table
├── form-version.repository.ts    snapshot history + field diff
└── undo-log.repository.ts   per-field undo/redo log
```

## Conventions

- **Server-only.** No imports from `src/lib/*` or `src/components/*`.
- **Row → DTO mapping** is each repo's job (`*RowToDto`, `decorate*`). Services
  receive DTOs, not raw Prisma rows.
- **Identity.** `uid` (8-hex, XOR checksum) is the stable identity for forms /
  fields / catalogs / options; `formId` / `serviceKey` / `code` are display
  slugs. Cross-table UID collision is the caller's job — mint via
  `mintUniqueUid(collectUsedUids(...))`.
- **Schema column.** `fe_workbench_form.schema` IS the canonical authoring field
  list (`FieldElement[]`). There is no separate `fields` / raw-AI column.
- **Catalogs** live on the unified `catalog` table (scope=`project`) with the
  authoring uid/options on the `fe*` columns — they are NOT a separate `fe_*`
  table.
- Accept a `Tx` (`PrismaClient | Prisma.TransactionClient`) so the publish/apply
  transaction in `publish.service` can compose repository calls.

## Rules to follow when editing

- `.claude/rules/prisma.md`, `data-layer.md`, `server-layer.md`.

## Tests

- `*.test.ts` next to each unit (Vitest, node env, mocked/seeded Prisma).

```
pnpm --filter @ga10/web test -- src/server/repositories/form-engine
```
