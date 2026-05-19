# AGENTS.md — Form Engine authoring services

> Server-side domain services for the Form Engine.
> These build the publish artifact and apply it, in-process, to the Gallium runtime tables.

## Structure

```
server/services/form-engine/
├── authoring.service.ts         all FE-2 CRUD operations — components, services,
│                                 workbench-forms, catalogs, versions, undo/redo.
│                                 Route Handlers must import from here, NOT from
│                                 @/server/repositories/form-engine directly.
├── package-builder.service.ts   builds the v0.4.x `.ga10form` package from
│                                 workbench forms + services + catalogs + i18n
├── publish.service.ts           in-process apply — writes a built package into
│                                 the runtime tables in ONE Prisma transaction
└── expression-eval.ts           XLSForm/XPath constraint/relevant/calculation
                                  evaluator (used by the builder for diagnostics)
```

## Public surface

- `buildPackage(ctx, projectId, tx?)` → `{ pkg, expressionIssues }` — the canonical, Zod-validated package plus advisory expression diagnostics. Throws `NotFoundError` (no project), `ConflictError` (no active component), `ValidationError` (built package failed the schema).
- `publish(ctx, projectId)` → `PublishResult` — builds the package inside a transaction and applies it to `form_definition`, `catalog` / `catalog_item`, and `translation`. Reports `formsApplied` / `catalogsApplied` / `renames` / `expressionIssues`.
- `publish.service.ts` re-exports `buildPackage` so callers publish without importing the builder directly.

## Layering

- Route Handlers under `app/api/form-engine/{package,publish}` call these services with the request `ctx`.
- Services call the FE-1 repositories (`@/server/repositories/form-engine`) and Prisma; they never touch HTTP.
- The package format **is** the `.ga10form` format — one canonical Zod schema in `@ga10/shared/schemas/form-engine`.

## Apply contract (integration-guide §6)

- §6.1 one transaction, generous timeout (`TX_TIMEOUT_MS = 180_000`).
- §6.2 idempotent upsert — consumer-side columns survive a re-apply.
- §6.3 field-key rename migration on runtime instance data (`form_response.values`).
- §6.4 editable catalogs merge; non-editable overwrite.
- Services are reported as applied (count only) — Gallium has no runtime service table.

## Rules to follow when editing

- `.claude/rules/server-layer.md`, `data-layer.md`, `prisma.md`.

## Tests

- `*.service.test.ts` next to each service — property-style builder tests + a build→apply round-trip fixture. Vitest, node environment, mocked Prisma.
