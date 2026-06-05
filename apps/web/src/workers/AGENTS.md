# AGENTS.md — apps/web/src/workers

Web Worker entry points. These modules run in a Worker/SharedWorker scope, **not**
on the main thread and **not** on the server.

## Layout

- `sync.worker.ts` — the Sync v2 engine host. Runs a single `SyncEngineCore`
  (`src/lib/sync/sync-engine.core.ts`). Serves two runtimes from one compiled
  module: a `SharedWorker` (one engine per origin; preferred) and a dedicated
  `Worker` (one engine per tab; fallback). Exposes the `SyncApi` via Comlink.
- `shared/worker-protocol.ts` — the Comlink `SyncApi` contract shared by the
  worker and the main-thread shim (`src/lib/sync/sync.client.ts`).

## Conventions

- Browser worker code only: no Node built-ins, no server imports (`src/server/*`),
  no React/DOM document access.
- Do **not** add a top-level `/// <reference lib="webworker" />`: it switches the
  whole `tsc` program's lib from DOM to WebWorker and breaks DOM-typed tests.
  Type worker-only globals with local minimal interfaces + narrow casts instead.
- Engine events fan out to every connected port; there is no `BroadcastChannel`
  and no primary-tab election (02-ARCHITECTURE §1.1).
- Worker modules are loaded via `new URL('../../workers/sync.worker.ts', import.meta.url)`
  so the bundler emits a separate chunk. Keep that URL statically analysable.

## Read first

- `tmp/sync-v2/02-ARCHITECTURE.md` §1.1 (SharedWorker, not tab election)
- `tmp/sync-v2/06-PHASE-F1-SYNC-ENGINE.md`
