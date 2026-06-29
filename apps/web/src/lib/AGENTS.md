# AGENTS.md — apps/web/src/lib

Client-side libraries — browser-safe code shared across components and hooks.
**Never** import from `src/server/*`.

## Layout

- `api/` — typed HTTP clients (one file per domain) that call the Route Handlers. This is
  the bridge between client code and the server.
- `actions/` — Server Action wrappers and client-callable action helpers.
- `auth/` — client-side session/auth helpers (access-token store, refresh client,
  session sync across tabs, `public-pages.ts`). No secrets, no JWT signing.
- `data/` — the `dataRepository` facade (ADR-007); see `data/AGENTS.md`.
- `db/` — Dexie (IndexedDB): offline cache, suggestion cache.
- `sync/` — offline sync engine client (outbox, conflict handling).
- `sw/` — service-worker handler logic extracted for unit testing (push +
  notificationclick branching; sw.ts wires these into the real SW events).
- `opfs/` — Origin Private File System helpers for staged offline uploads.
- `upload/` — pure upload state machine driving `useLibraryUpload`.
- `telemetry/` — batched, opt-in client telemetry (track/flush → /api/telemetry/sync).
- `catalog/` — catalog lookup helpers.
- `format/` — locale-aware date / number / language-flag formatters (`datetime`,
  `language-flags`).
- `search/`, `dashboard/`, `constants/`, `crypto/`, `utils/` — domain helpers
  for their respective features.
- Top-level utilities: `theme.ts` / `theme-utils.ts`, `phone-format.ts`,
  `vcard.ts`, `contact-completeness.ts` / `contact-export.ts`, `color-contrast.ts`,
  `nav.ts`, `csrf.ts`, `client-logger.ts`, `resource-utils.ts`,
  `library-constants.ts`, `version.generated.ts`.

## Conventions

- Browser-safe only: no Node built-ins, no Prisma, no secrets, no server env.
- `api/*` clients return typed results and throw `ApiError` — do not swallow errors.
- Prefer pure functions; keep formatting deterministic per locale.
- Anything server-only belongs in `src/server/*`, reached through `api/*`.

## Read first

- `.claude/rules/data-layer.md`
- `.claude/rules/i18n.md` (for `format/`)
