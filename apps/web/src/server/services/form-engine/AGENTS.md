# AGENTS.md — Form Engine server services

> Server-side domain services for the rebuilt Form Engine (Phase 2b).
> They author the `fe_*` tables, build the publish artifact, and apply it
> in-process to the Gallium runtime tables. Non-AI only — AI is Phase 8.

## Structure

```
server/services/form-engine/
├── authoring.service.ts          all CRUD ops — project / components / services /
│                                 workbench-forms / catalogs / versions / undo-redo.
│                                 Route Handlers import from HERE, never from
│                                 @/server/repositories/form-engine directly.
├── package-builder.service.ts    builds the canonical FormEnginePackage from the
│                                 authoring tables, scoped to the active component.
├── publish.service.ts            in-process apply — writes a built package into the
│                                 runtime tables (form_definition + catalog +
│                                 translation) in ONE Prisma transaction.
├── resolver.service.ts           runtime form resolution (schema + catalogs +
│                                 columns + i18n + initial values) for the renderer.
├── submit.service.ts             hardened submit — server-side Zod re-validation via
│                                 buildResponseSchema, cross-field rules, value
│                                 indexing into form_field_value, audit log.
├── draft.service.ts              partial-response autosave (form_response.status=draft).
├── analytics.service.ts          per-form aggregates over form_response/field_value.
├── templates.service.ts          template library; seeds workbench forms.
├── scoring.service.ts            response score engine (option scores → total + band).
├── expression-eval.ts            XLSForm/XPath constraint/relevant/calculation
│                                 structural validator (fail-safe; advisory).
├── cross-field.ts                cross-field rule evaluator (gte / sum-equals / required-if).
├── classify-operation.ts        schema-diff classifier (safe / forward-only / unsafe).
└── turnstile.ts                  Cloudflare Turnstile verifier for public submits.
```

## Layering

- Route Handlers (Phase 2c) call these services with the request `ctx`.
- Services call the FE repositories (`@/server/repositories/form-engine`) +
  the runtime `form.repository`; they never touch HTTP.
- Server-only: NO imports from `src/lib/*` or `src/components/*`. The resolver's
  i18n helpers + `CatalogOption` type are inlined here for that reason.

## Identity & schema notes

- `uid` (8-char hex, XOR checksum) is the stable identity for forms / fields /
  catalogs / options. `formId` / `serviceKey` / `code` are display slugs.
- `fe_workbench_form.schema` IS the canonical authoring field list
  (`FieldElement[]`). There is NO separate `fields` / raw-AI column.
- The runtime form `slug` == the workbench form `uid` (publish identity key).

## Apply contract (publish.service)

- One transaction, generous timeout (`TX_TIMEOUT_MS = 180_000`).
- Idempotent upsert — consumer-side columns survive a re-apply.
- Field-key rename migration on runtime instance data (`form_response.values`)
  via parameterized raw SQL; incoming-wins collision policy.
- Editable catalogs merge; non-editable overwrite.
- Services are count-only — Gallium has no runtime service table.

## AI seams (Phase 8 — DO NOT implement here)

- `authoring.service.ts → getAnalyzableForm` is the NON-AI analyze pre-flight
  only. The actual AI analyze enqueue (document → model → schema write-back) is
  deferred; the marker is `TODO(form-redesign Phase 8): AI` in that file.
- No AI service files exist in this directory by design.

## Rules to follow when editing

- `.claude/rules/server-layer.md`, `data-layer.md`, `prisma.md`.

## Tests

- `*.test.ts` next to each unit. Vitest, node environment, mocked Prisma.
  The publish + package-builder round-trip tests exercise the real builder.
```
pnpm --filter @ga10/web test -- src/server/services/form-engine src/server/repositories/form-engine
```
