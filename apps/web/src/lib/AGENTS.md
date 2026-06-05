# AGENTS.md — apps/web/src/lib

Client-side libraries — browser-safe code shared across components and hooks.
**Never** import from `src/server/*`.

## Layout

- `api/` — typed HTTP clients (one file per domain) that call the Route Handlers. This is
  the bridge between client code and the server.
- `actions/` — Server Action wrappers and client-callable action helpers.
- `db/` — Dexie (IndexedDB): offline cache, suggestion cache.
- `sync/` — offline sync engine client (outbox, conflict handling).
- `sw/` — service-worker handler logic extracted for unit testing (push +
  notificationclick branching; sw.ts wires these into the real SW events).
- `telemetry/` — batched, opt-in client telemetry (track/flush → /api/telemetry/sync).
- `catalog/` — catalog lookup helpers.
- `format/` — locale-aware date / number / name / address / phone formatters.
- Top-level utilities: `theme.ts`, `phone-format.ts`, `vcard.ts`, `contact-*.ts`.

## Conventions

- Browser-safe only: no Node built-ins, no Prisma, no secrets, no server env.
- `api/*` clients return typed results and throw `ApiError` — do not swallow errors.
- Prefer pure functions; keep formatting deterministic per locale.
- Anything server-only belongs in `src/server/*`, reached through `api/*`.

## Read first

- `.claude/rules/data-layer.md`
- `.claude/rules/i18n.md` (for `format/`)
