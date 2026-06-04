# E2E harness — app-level findings (2026-06-04)

These surfaced while running the new reports document-import e2e
(`apps/web/e2e/reports-document-import.spec.ts`) against a live local stack.
They are **app-/harness-level, not reports-module**, and affect every e2e spec.

**Decision (2026-06-04):** documented only — shared config was intentionally
**not** modified. Pick these up as a separate infra task when convenient.

---

## A. Dev port is inconsistent across the app

| Place | Port |
|---|---|
| `apps/web` `pnpm dev` (`next dev -p 3650`) | **3650** |
| `apps/web/playwright.config.ts` (`baseURL` + `webServer.url`) | **3000** |
| `.env` `WEBAUTHN_ORIGIN` | **3000** |
| `.env` `NEXT_PUBLIC_APP_URL` | **3650** |

Consequence: `pnpm test:e2e` cannot run locally as-is — Playwright starts the dev
server on 3650 but polls/targets 3000 and times out. The run was forced through
with `E2E_BASE_URL=http://localhost:3650` + reusing an already-running dev server.

**Fix:** pick one canonical port and align all four. Cleaner still: derive
`playwright.config` `baseURL`/`webServer.url` from a single env (`PORT` /
`E2E_BASE_URL`) instead of hardcoding 3000, and make `.env` self-consistent.

## B. e2e runs against the dev server (cold-compile slowness)

`webServer.command` is `pnpm dev`. Next.js dev compiles each route on first hit:
`/reports/templates` and `/reports/designer/new` took ~11s each cold; the
post-login navigation to `/` cold-compiled past the 10s `waitForURL` in
`auth.setup.ts`, failing setup. Once routes were warm the full suite ran in ~30s.

**Fix:** run the CI/"official" `test:e2e` against a production build
(`next build && next start`) — no cold-compile, the 10s login wait is safe, and
the flaky "waiting for element / navigation" retries disappear. Keep the dev
server only for local `--ui` iteration.

## C. A full-screen `aria-hidden` div intercepts modal clicks (verify if real)

When the PrimeReact review-modal is open, an empty `<div aria-hidden="true">`
(from the dashboard root) sits over it in the headless render: a positional
click — even `{ force: true }` — lands on the backdrop, not the dialog button.
The spec works around it with `dispatchEvent('click')`.

**Action:** confirm in a real browser whether the "Generate template" button in
the import review modal is clickable. If yes → headless-only artifact, workaround
is fine. If no → real z-index/stacking bug (likely the Dialog `appendTo` /
overlay layering) worth fixing app-wide.

## D. `auth.setup.ts` login wait is tight for cold dev (10s)

`page.waitForURL(..., { timeout: 10_000 })`. Fine against a built app (B); too
tight against a cold dev server. Resolved by B; otherwise warm routes in a
global-setup or raise the timeout.

---

### Possible minor UI bug (reports-module, separate)

After **Replace + Generate** in the import review modal, the modal did not
auto-close in e2e (status stayed `review`). The `REPLACE_CANVAS` reducer
(`apps/web/src/hooks/useReportCanvas.ts`) does not validate, so it isn't a schema
rejection. Not covered by unit tests. Worth confirming whether the dialog closes
in real usage.
