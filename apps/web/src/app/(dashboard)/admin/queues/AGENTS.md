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
  `{ queues, ts }` for the 12 monitored queues. Reads the registry (below); per queue
  it issues **one** `getJobCounts('active','waiting','delayed','paused','completed','failed')`
  plus `isPaused()`, reusing the producer singletons — no per-request `new Queue()`/`close()`.

## Layout (sticky header, body-only scroll)

`page.tsx`'s `<main>` is a bounded flex column (`height:100%; display:flex;
flexDirection:column; minHeight:0`) filling the AppShell `<main class="flex-1
overflow-y-auto">` (a flex-1 child of a 100vh column, so `height:100%` is definite) —
**NOT** the shared `fullWidthPage` (which has no height). `.qb-board` and `.qb-table-wrap`
are `flex:1 1 0; minHeight:0`; the caption row is `flex:0 0 auto` (fixed); `.qb-table-scroll`
is the only `overflow:auto` scroller and `.qb-table thead th` is `position:sticky; top:0`.
This bounded-height chain is REQUIRED — without it the `flex:1 1 0` body collapses to 0.
On `< 768px` the table is hidden, cards show, and `.qb-board` opts out (`flex:0 1 auto`) so
the page scrolls normally.

## Monitored queues (12)

Single source of truth: `apps/web/src/server/queues/monitored.ts` (`MONITORED_QUEUES`),
which reuses the producer `Queue` singletons. Selection criterion: **operational queues
with user-facing SLA**, i.e. work the user can wait on and that admins need to triage.

| # | Queue | Producer | Worker |
|---|---|---|---|
| 1 | `email` | `server/queues/email.queue.ts` | `apps/worker` |
| 2 | `notification` | `server/queues/notification.queue.ts` | `apps/worker` |
| 3 | `dms-scan` | `server/queues/dms-scan.queue.ts` | `apps/worker` |
| 4 | `report-generate` | `server/queues/report-generate.queue.ts` | `apps/worker` |
| 5 | `embed-beneficiary` | `server/queues/embed-beneficiary.queue.ts` | `apps/worker` |
| 6 | `embed-search` | `server/queues/embed-search.queue.ts` | `apps/worker` |
| 7 | `embed-dms-chunk` | `server/queues/embed-dms-chunk.queue.ts` | `apps/worker` |
| 8 | `embed-library` | `server/queues/embed-library.queue.ts` | `apps/worker` |
| 9 | `entity-audit` | `server/queues/entity-audit.queue.ts` | `apps/worker` |
| 10 | `system-settings` | `server/queues/system-settings.queue.ts` (favicon resize) | `apps/worker` |
| 11 | `data-import-validate` | `server/queues/data-import-validate.queue.ts` | `apps/worker` |
| 12 | `data-import-execute` | `server/queues/data-import-execute.queue.ts` | `apps/worker` |

**Explicitly excluded** (out of scope of an admin-ops board): AI/embedding inference
batch workers, scheduler-internal queues, the translation-ai queue, and the **deprecated
no-op `data-import` queue** (no worker consumes it). If you add a new queue, ask first:
does it have a user-visible SLA? — then add it to `MONITORED_QUEUES`.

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
  and `error.retryNow`. Screen reader only: `srUpdated`. Status badges/glyph:
  `pausedBadge`, `pausedBadgeTitle`, `idleBadge`, `idleBadgeTitle`, `failedWarningAria`.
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
- Row order: `sortQueuesForDisplay` floats problem queues (`failed > 0` or paused) to
  the top (failed-count desc, paused before non-paused on ties); everything else keeps
  `MONITORED_QUEUES` order. `data-testid`s are name-based, so order is presentation-only.
- Headers are **neutral** (`--color-muted`) with a small status-colour **dot accent**
  (`.qb-th-dot` + `.qb-dot-*`) as the legend — not six coloured header texts.
- Cell colouring: `cell-pos` for any positive value, `cell-failed-pos` (font-weight
  600) for `failed > 0`, `cell-zero` (muted) for `0`. Failed cells with `> 0` also get a
  faint red wash (`.qb-td-failed`, token `--queue-failed-wash`) + a warning glyph. Rows use
  subtle zebra striping (no per-row borders). Hex literals are forbidden in JSX/CSS rules —
  colours come from `var(--queue-*)` / `var(--color-*)` tokens (incl. `--queue-pill-*`,
  `--queue-paused-accent`, `--color-*-error`) with `[data-mode="dark"]` overrides.
- Queue states: a **paused** *queue* (`isPaused`, distinct from the paused-job count) shows
  the amber `PAUSED` badge; an **idle** queue (all counts 0 → `isQueueIdle`) shows the `IDLE`
  badge and dims its name — a stalled-worker hint.
- `data-testid`s are stable contracts; see `e2e/admin-queues.spec.ts`. Added:
  `queue-paused-<name>`, `queue-idle-<name>`.

## Out of scope

- `apps/worker/**` — workers/consumers are owned by the worker team.
- `health-client.tsx` — separate dashboard; the queues board is **not** its
  replacement. The board does not regress its consumer; if you add a `data-testid`
  to the queues board, do not touch `health-client.tsx`.
- Refactor to a shared BullMQ producer factory (existing
  `apps/web/src/server/queues/*.queue.ts` already share the `bullmqConnection`
  singleton; the board's read-side registry is `monitored.ts`).
- The `getPausedCount()` method (deprecated in BullMQ ≥5) — the endpoint reads all six
  states in one `q.getJobCounts(...)` call plus `q.isPaused()`.
- `apps/worker/src/bull-board.ts` parity: it does not list `entity-audit` /
  `system-settings` (worker-owned UI). The admin board still reports their counts; that
  divergence is the worker team's call, not this module's.
