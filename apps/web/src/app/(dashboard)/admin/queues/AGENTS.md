# AGENTS.md — `apps/web/src/app/(dashboard)/admin/queues`

Read-only BullMQ stats board. Embeds in the admin sidebar; no Bull-Board / Arena.

## Scope

- Server Component entrypoint at `page.tsx`: header + breadcrumb + mounts the board.
- Client Component at `queue-board-client.tsx`: state, polling, render of table/cards/states.
- CSS module at `queue-board.css`: tokens `--queue-*`, keyframes (`queue-pulse`,
  `queue-spin`, `queue-shimmer`), responsive table↔cards, dark mode, `prefers-reduced-motion`.
- Pure helpers at `queue-board.helpers.ts`: extracted for unit testing (no React, no
  next-intl, no Node-only imports — keep it that way).
- Endpoint at `apps/web/src/app/api/admin/queues/route.ts`: GET; returns
  `{ queues, ts }` for the 9 curated queues.

## Curated queues (9)

Hardcoded in the endpoint as the only `QUEUE_NAMES` source. Selection criterion:
**operational queues with user-facing SLA**, i.e. work the user can wait on and
that admins need to triage.

| # | Queue | Producer | Worker |
|---|---|---|---|
| 1 | `email` | `server/queues/email.queue.ts` | `apps/worker` |
| 2 | `notification` | `server/queues/notification.queue.ts` | `apps/worker` |
| 3 | `dms-scan` | `server/queues/dms-scan.queue.ts` | `apps/worker` |
| 4 | `report` | `server/queues/report.queue.ts` | `apps/worker` |
| 5 | `embed-beneficiary` | `server/queues/embed-beneficiary.queue.ts` | `apps/worker` |
| 6 | `embed-dms-chunk` | `server/queues/embed-dms-chunk.queue.ts` | `apps/worker` |
| 7 | `embed-library` | `server/queues/embed-library.queue.ts` | `apps/worker` |
| 8 | `entity-audit` | `server/queues/entity-audit.queue.ts` | `apps/worker` |
| 9 | `system-settings` | `server/queues/system-settings.queue.ts` (favicon resize) | `apps/worker` |

**Explicitly excluded** (out of scope of an admin-ops board): AI/embedding inference
batch workers, scheduler-internal queues, the translation-ai queue. If you add a new
queue, ask first: does it have a user-visible SLA?

## Auth

- Permission: `admin:queues` with `read` action (Casbin). The endpoint enforces
  via `enforce(claims.roles, 'admin:queues', 'read')`. User-facing strings use
  the shorthand `admin:queues (read)`, never `admin:queues:read` (concatenation
  would mean a different permission).
- 403 renders the `kind: 'denied'` error banner; no data is fetched on retry.

## i18n

- Namespace: `adminPages.queues.*`. Dot notation, no deep nesting. Seven locales:
  `ar`, `de`, `en`, `es`, `fr`, `it`, `pt`.
- Required keys per spec annex A: `metaTitle`, `breadcrumb`, `title`, `subtitle`,
  `loading`, `accessDenied`, `requestFailed`, `couldNotReach`, `updated`,
  `refreshIn`, `refreshNow`, `processing`, `tableHeaders.queue`, `status.*` (6),
  optional `empty`. Added for the error banner: `error.{denied,http,network}.{title,body}`
  and `error.retryNow`. Screen reader only: `srUpdated`.
- The refresh icon is the **PrimeIcon `pi pi-refresh`** rendered in JSX — do
  **not** put the `↻` glyph in the `refreshNow` translation string.

## Polling

- 10 s fixed interval (`REFRESH_INTERVAL_MS`). Single `setInterval` for fetch,
  separate `setInterval` for the 1 s countdown tick so display doesn't stutter
  with the network.
- Pauses on `document.visibilitychange` (tab hidden). On becoming visible, resets
  the countdown and refetches immediately.
- `AbortController` per fetch; in-flight requests are aborted on unmount or on a
  new fetch starting.

## Conventions (specific to this module)

- Server Component by default (`page.tsx` is the only one); the client component
  is the only `'use client'` file in this directory.
- The client uses `useTranslations('adminPages')` directly (not via prop) — this
  matches the rest of the dashboard (`AppShell`, `DataBrowser`, etc.) and keeps
  the boundary simple. `page.tsx` independently calls `getTranslations` for
  the metadata and header.
- Status column order is canonical: `active, waiting, delayed, paused, completed,
  failed`. Drives both the table and the mobile cards. Reordering requires
  updating `STATUS_META` and `STATUS_ORDER` in `queue-board.helpers.ts`.
- Cell colouring: `cell-pos` for any positive value, `cell-failed-pos` (font-weight
  600) for `failed > 0`, `cell-zero` (muted) for `0`. Hex literals are forbidden
  in JSX — colours come from `var(--queue-*)` via the CSS module.
- `data-testid`s are stable contracts; see `e2e/admin-queues.spec.ts`.

## Out of scope

- `apps/worker/**` — workers/consumers are owned by the worker team.
- `health-client.tsx` — separate dashboard; the queues board is **not** its
  replacement. The board does not regress its consumer; if you add a `data-testid`
  to the queues board, do not touch `health-client.tsx`.
- Refactor to a shared BullMQ producer factory (existing
  `apps/web/src/server/queues/*.queue.ts` already share the `bullmqConnection`
  singleton — that is the only shared abstraction we need).
- The `getPausedCount()` method (deprecated in BullMQ ≥5) — use
  `q.getJobCounts('paused')` as the endpoint already does.
