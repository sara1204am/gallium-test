# AGENTS.md — apps/web/src/lib/data

The `dataRepository` (ADR-007) — the SINGLE client-side access point for the 13
syncable entity types. Components must NOT `fetch('/api/...')` directly for these
entities; they go through `dataRepository`, which dispatches each call to an
online or offline backend based on connectivity.

See `.claude/rules/data-layer.md` (authoritative) and
`tmp/sync-v2/06-PHASE-F1-SYNC-ENGINE.md` / `11-PHASE-F6-ENTITIES.md`.

## Layout

- `types.ts` — cross-backend contracts: `DataFilter`, `DataEvent`, `DataRecord`,
  `DataBackend`, `DataRepository`, `EntityEndpoint`.
- `online-backend.ts` — HTTP backend over the existing Route Handlers (consumed
  by TanStack Query at the UI layer). `ENTITY_ENDPOINTS` maps entity → REST path;
  seeded with the 5 CRITICAL entities, widened to all 13 in F6.
- `offline-backend.ts` — Dexie backend: reads `syncSnapshot`, stages writes in
  the sync outbox via an injected `queueOp` (the SharedWorker engine).
- `selector.ts` — connectivity-aware selection (`selectBackend()`), plus
  `installConnectivityAwareRepository()` which binds the default singleton to
  both backends. Connectivity status is read through an injectable provider so
  there is no hard dependency on the F2 `connectivityStore`; defaults to
  `navigator.onLine`, then `'online'`.
- `index.ts` — the public facade: `dataRepository` singleton,
  `createDataRepository()` (DI for tests), `configureDataRepository()`.
- `repo-helpers.ts` — `repoGetMany<T>` / `repoGetOne<T>` typed read helpers for
  closed domain row interfaces (`BeneficiaryRow`, `LibraryItem`, `Contact`, …)
  that have no `DataRecord` index signature. Used by the `@/lib/api/*` wrappers
  (F6 DATA-004..009) so entity reads route online→API / offline→Dexie without
  scattering casts at every call site.

## Conventions

- Browser-safe only; never import from `src/server/*`.
- Backends are plain async sources — no React. The TanStack Query / hook wiring
  lives in F6 consumers.
- New entities: add an `ENTITY_ENDPOINTS` entry + a `sync-registry.ts` entry; do
  NOT write a sibling repository class.
- Keep `types.ts` free of `fetch`/Dexie imports so it stays the shared contract.

## Read first

- `.claude/rules/data-layer.md`
- `.claude/rules/testing.md`
