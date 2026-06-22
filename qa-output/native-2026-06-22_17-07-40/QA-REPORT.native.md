# QA Audit Report (native tooling)

- **Mode:** default
- **Branch / commit:** `feat/skill-qa` @ `7b0e4f15`
- **Verdict:** ⛔ BLOCKED (1× P0 — `typecheck` fails with 98 errors)
- **DB target:** `localhost:5433/ga10` (docker `ga10-postgres`, local/ephemeral — reset with user consent)

## Summary
| Layer | P0 | P1 | P2 |
| --- | --- | --- | --- |
| Static (Stage 0) | 1 | 1 | 3 |
| DB | 0 | 1 | 2 |
| Functional | 0 | 2 | 1 |
| UX | 0 | 2 | 5 |
| UI | 0 | 0 | 0 |
| Portal | 0 | 1 | 0 |
| **Total** | **1** | **7** | **11** |

> **Coverage — two passes.** (1) Default deterministic pipeline + manual MCP walk of 4
> routes; (2) **live Playwright walk of all 47 staff routes** (UX/UI across every module —
> §4/§4b reflect this). A **deep multi-agent code audit of all 35 API module groups (DB +
> Functional)** is also running; its confirmed findings will be appended (marked 🔬) when it
> finishes, so the **Functional row above is pre-deep**. Portal (`aud:portal`) **was**
> walked live (§4c) — but a redirect bug blocked it, so portal **content/i18n is unassessed**.

Positive confirmations (known failure modes that did **not** reproduce): combined/stacked
filters on `/api/beneficiaries` (21 permutations all 200); modal z-index ("modal under
table"); modal typography ("bigger letters in modal"); **all 47 staff routes return 200,
no 4xx/5xx, no blank/error screens, no uncaught page errors** (live walk —
`ui-walk.results.json`, `ui-walk.log`).

---

## 1. Static (Stage 0)

- **[P0] `pnpm typecheck` fails — 98 errors across ~80 files.** Root cause: a **duplicate
  `ioredis`** install (`apps/web/node_modules/ioredis` vs
  `apps/web/node_modules/bullmq/node_modules/ioredis`) makes every BullMQ `connection:
  Redis` assignment fail — `Type 'Redis' is not assignable to type 'ConnectionOptions'`.
  The `pnpm.overrides` ioredis pin in root `package.json` is **not** deduping bullmq's
  nested copy. Hits real route handlers, every `src/server/queues/*.queue.ts`, services,
  schedulers, and scripts. Evidence: `typecheck-errors.txt` (full list).
  Example: `src/server/queues/contact-followup-score.queue.ts:11`, `src/app/api/dms/[id]/parse/route.ts`, `src/server/services/beneficiary.service.ts`.
- **[P1] `pnpm lint` — 8 errors**, all `lint/a11y/noSvgWithoutTitle` on static SVG assets
  (`public/favicon.svg`, `public/flags/4x3/{de,es,fr,gb,it,pt,sa,...}.svg`). Low real impact
  (decorative/static), but error-level per the rubric. Evidence: `lint-errors.txt`.
- **[P2] `pnpm lint` — 1342 warnings + 256 infos.** `biome.json` `$schema` is 2.4.15 vs CLI
  2.5.0 (config-version mismatch); deprecated `recommended` linter field; `noImportantStyles`,
  `noDescendingSpecificity`, `noConsole`, `noNonNullAssertion`, `useBiomeIgnoreFolder`.
- **[P2] `pnpm format:check` fails (exit 2)** — "Error occurred when checking code style in
  13 files" (prettier parse errors on non-source files swept by the `**/*.md` glob).
- **[P2] `pnpm doctor:json` cannot run on Windows** — `ERR_UNSUPPORTED_ESM_URL_SCHEME …
  Received protocol 'd:'`: `scripts/ga10-doctor` passes a raw `D:\…` path to dynamic
  `import()` instead of a `file://` URL. The whole doctor stage is **not run** here.

## 2. DB

DB core is **healthy**: `prisma validate` ✓; schema↔migration **drift = "No difference
detected"** (verified manually with the shadow DB env set); all **122 migrations apply
cleanly from scratch**; seed succeeds → 7 users, 25 beneficiaries, 9+12+6 catalogs, 100
library resources, 100 alerts, 53 indicators, 1718 measurements, full `/admin/logs` sample.
Evidence: `db-reset.txt`, `db-seed-real.txt`, `db-checks.json`.

- **[P1] Root `db:*` scripts are broken on pnpm 9.15.** `db:seed`, `db:reset`, `db:migrate`,
  `db:studio` all run `pnpm --filter @ga10/web prisma <cmd>` **without `exec`**, so pnpm
  looks for a script named `prisma` and fails: *"None of the selected packages has a
  'prisma' script"*. Combined with **no `prisma.seed` config** in `apps/web/package.json`,
  `prisma migrate reset` also does **not** auto-seed. Net effect: a fresh setup following the
  documented root commands ends up **unseeded** (only migration-inserted rows: `system_setting`,
  `casbin_rule`, `retention_policy`). Correct invocation is `pnpm --filter @ga10/web db:seed`
  (`tsx prisma/seed.ts`). Evidence: `db-seed.txt`. — `package.json:24` (root).
- **[P2] The audit's own drift check (`scripts/qa-audit/db-checks.mjs`) is a no-op as wired.**
  It computes `--shadow-database-url` from `process.env.DATABASE_URL` in the **parent** node
  process, which never loads `.env` (only the spawned Prisma subprocess does via `dotenv`),
  so it passes an empty URL and Prisma prints help → reports *"drift not checked"* instead of
  actually validating. Drift had to be run manually. — `scripts/qa-audit/db-checks.mjs:73`.
- **[P2] 36 data-losing DDL statements** flagged across migrations (DROP TABLE/COLUMN) —
  all **intentional historical refactors** (legacy reports drop, form-engine redesign, office
  refactor, consent unify, glossary prune, office-AI-budget removal). Surfaced for review, not
  a defect. Evidence: `db-checks.json`.

## 3. Functional

- **[P1] 4× `src/lib/auth/session-channel.test.ts` fail** — every test asserts a
  `BroadcastChannel` message is delivered to other tabs and gets `expected [] to contain
  { type: 'session_started' | 'session_ended', … }`. `BroadcastChannel` is not delivering in
  the vitest/jsdom environment (env limitation or regression). Evidence: `unit-tests.txt`.
- **[P1] 1× `src/server/http/with-auth.test.ts` fails** — `GET /api/beneficiaries → 401`
  **times out at 5007 ms**. The rate-limiter connects to Redis at `127.0.0.1:6379` while
  `.env` sets `REDIS_URL=redis://127.0.0.1:6380` → `ECONNREFUSED 127.0.0.1:6379`, retries with
  backoff, test times out. Port mismatch (something ignores `REDIS_URL`). Evidence: `unit-tests.txt`.
- **[P2] jsdom CSS noise** — hundreds of `Error: Could not parse CSS stylesheet` from
  PrimeReact's `@layer primereact { … }` (jsdom doesn't support `@layer`). Pollutes test
  output; not a failure. (`unit-tests.txt` is ~46 MB mostly from this.)
- **Passing:** `packages/shared` 22 files, `packages/mcp-runtime` 1, `apps/worker` 9, `apps/web`
  344 passed / 2 skipped (2 files failed).
- **✅ Combined-filter probe (the reported "combined filters error the screen" scenario):**
  21 permutations against `/api/beneficiaries` — advanced base64 `filter` groups (AND/OR),
  multi-condition, `contains`/`gt`/`gte`/`neq`, advanced+simple combined, unknown fields,
  type-mismatched ops, sort+filter — **all returned 200**. `decodeFilterParam` fails safe on
  bad input. **Bug does not reproduce at the API level.**

## 4. UX  *(live walk of all 47 staff routes — `walk_*.png`, `ui-walk.results.json`)*

- **[P1] CSP blocks MinIO-served images app-wide.** The user avatar is served from
  `http://localhost:9200/ga10-dms/…` (presigned MinIO URL) but the CSP `img-src 'self' data:
  blob: https:` rejects the plain-`http` origin → a CSP console error on **all 47 routes**
  and a broken avatar everywhere. Dev-config caveat (prod MinIO behind https), but the running
  app logs it on every page. Repro: load any authenticated page → console. Evidence:
  `ui-walk.results.json` (`cspAvatarErrors`/`consoleErrors` on every route).
- **[P1] Broken i18n interpolation in a destructive confirm.** `/admin/form-engine/workbench`
  throws `IntlError: FORMATTING_ERROR: the intl string context variable "name" was not provided
  to the string "[NEEDS REVIEW] Delete form {name}"` — the **Delete form** confirmation renders
  a broken/placeholder label (and the key is `[NEEDS REVIEW]`, i.e. untranslated). Repro: open
  the form-engine workbench → form row delete. Evidence: `ui-walk.log` + `walk_admin_form-engine_workbench.png`.
- **[P2] Widespread untranslated UI (`[TODO]`/`[NEEDS REVIEW]`) in the `es` locale —
  whole modules, not just chrome.** `[TODO]`-string counts per page from the live walk:
  `/admin/anonymizer` **25**, `/admin/consent` **22**, `/admin/form-engine` **18**, `/ai` **12**,
  `/admin/form-engine/workbench` **12**, `/dms` **10**, `/admin/users/invite` **10**,
  `/consent` **7**, `/admin/standalone-forms` **6**, `/beneficiaries/new` **5**. Samples:
  `[TODO] Bulk anonymization`, `[TODO] New agreement`, `[TODO] Publish to runtime`,
  `[TODO] New conversation`, `[TODO] Email address *`, `[TODO] Create standalone`. The
  beneficiary consent gate (`/consent`) is itself untranslated (`[TODO] BEFORE YOU CONTINUE`,
  `[TODO] I accept the terms`, `[TODO] Decline & sign out`) — a gating flow. Evidence:
  `ui-walk.results.json` (`todoCount`/`todoSamples`).
- **[P2] Two runtime `IntlError: MISSING_MESSAGE` (raw key shown + console error):**
  `adminBugReports.severity.critical` is missing for locale `es` on `/admin/bug-reports`
  (severity badge), plus a **server-side** `MISSING_MESSAGE` rendered on `/admin`. Evidence:
  `ui-walk.log`.
- **[P2] i18n `[TODO]` leaks in global chrome (every page):** `[TODO] Hide AI assistant`,
  `[TODO] Open search` / `[TODO] Search…`, `[TODO] Help & support`, `[TODO] Ask the assistant`.
- **[P2] i18n — Add-beneficiary form fully untranslated** (modal title `[TODO] Add beneficiary`,
  submit `[TODO] Create beneficiary`, labels `First name / Last name / Email / Username /
  Password / IDENTITY` in English). Evidence: `qa-beneficiary-new-modal.png`.
- **[P2] i18n — beneficiaries table column headers in English** while the page is Spanish.
- **✅ No blank / infinite-spinner / error / dead-end screens** on **any** of the 47 routes;
  every route returns 200 and renders (seeded data present). Evidence: `ui-walk.log`.

## 4b. UI

- **✅ All 47 staff routes render (HTTP 200)** with no 4xx/5xx sub-requests and no uncaught
  page (`pageerror`) exceptions. Screenshots: `walk_*.png` (one per route).
- **✅ Modal z-index correct** — the Add-beneficiary modal renders **above** the table with a
  proper dimmed backdrop. Known "modal under the table" failure mode does **not** reproduce.
  Evidence: `qa-beneficiary-new-modal.png`.
- **✅ Modal typography consistent** with the page (no oversized modal text). Known "bigger
  letters in modal" failure mode does **not** reproduce.
- **Console:** the only recurring console error is the app-wide CSP avatar block (§4 UX,
  P1); plus 3 routes emit `IntlError` console errors (§4 UX). No other console errors across
  the 47-route walk. Evidence: `ui-walk.results.json`.
- Screenshots: `qa-dashboard.png`, `qa-beneficiary-new-modal.png`, `qa-reports.png`, `walk_*.png` (×47).

## 4c. Portal (live walk — `aud:portal`, logged in as `sofia.garcia01`)

- **[P1 — candidate P0] Portal is non-navigable: every route bounces to login with
  `session_expired`.** `POST /api/portal/login` succeeds and lands on `/portal`, but on
  **all 10 portal routes** the page then hard-redirects to
  `/portal/login?reason=session_expired&next=…`. Root cause: a **shared root provider runs
  staff session/AI probes on portal pages** — `GET /api/auth/me` and `GET /api/ai/capabilities`
  return **401** (the session is `aud:portal`, not staff), and the generic client's
  unauthorized handler (`apps/web/src/lib/api/client.ts:54-55`,
  `window.location.replace('/portal/login?reason=session_expired&next=…')`) evicts the
  beneficiary. Not a cookie artifact: `COOKIE_SECURE=false` in dev and the staff walk stayed
  logged in across 47 routes with the same cookie attrs, so the portal cookie is valid; the
  redirect is the staff-401-on-portal path. Repro: portal-login as any seeded beneficiary →
  navigate to any `/portal/*`. Evidence: `portal-walk.log`, `portal-walk.results.json`
  (10/10 routes `finalUrl=/portal/login?reason=session_expired`, `badResponses` = the two
  staff 401s), `client.ts:54-55`.
  *Severity note:* observed behavior is a fully broken portal nav (= P0 by the rubric), held at
  **P1** pending confirmation it reproduces for a real beneficiary browser (vs an artifact of
  the automated fresh-context walk racing the staff probe before portal hydration). **Confirm
  against the portal e2e suite (`e2e/portal/navigation.spec.ts`) before release.**
- **⚠ Portal content / i18n UNASSESSED.** Because every route redirected to login before
  content rendered, the portal pages' actual UX/UI, i18n, empty states, and z-index could
  **not** be evaluated. Screenshots `portal_*.png` show the login page, not the destination.
  Re-run once the redirect is fixed (or with the staff probe disabled on portal).

## Not run / skipped

- **Deep multi-agent code audit (DB + Functional, all 35 API module groups)** — launched
  (workflow `wg9ltzo2t`); **still running** at time of writing. Confirmed findings will be
  appended here (marked 🔬). The Functional row is therefore **pre-deep**.
- **Portal content QA** — the portal live walk ran (§4c) but was **blocked by the
  session_expired redirect bug**, so portal page content/i18n/states remain unassessed.
  Re-walk after that bug is fixed.
- **`pnpm test:e2e` (chromium smoke subset)** — launched but **did not complete** (~9 min;
  cold turbopack + `workers:1`); stopped. Inconclusive; not counted. Those flows (auth,
  navigation, beneficiaries) were instead verified via the live Playwright walk + MCP.
- **Full e2e matrix** (firefox/webkit/mobile-chrome/portal, ~70 specs, offline/PWA/stress
  `@flaky`) — out of scope.
- **`pnpm doctor:json`** — not run (Windows ESM path crash, §1). **`pnpm knip:check`** — not
  run (`knip` not installed).

## Verdict

**⛔ BLOCKED.** One P0 (`typecheck`: 98 errors from the duplicate-ioredis/bullmq type clash)
blocks ship — `tsc --noEmit` does not pass. Fix the ioredis dedupe (align bullmq's nested
ioredis to the pinned 5.10.1, or adjust the connection typing) and re-run.

Beyond the blocker, the **live all-modules walk surfaced a broad i18n problem** the static
checks can't see: entire modules (anonymizer, consent, form-engine, AI, DMS, invite,
standalone-forms) ship untranslated `[TODO]`/`[NEEDS REVIEW]` strings in the `es` locale,
including a **broken `Delete form {name}` interpolation in a destructive dialog** and the
**beneficiary consent gate**. These are P1/P2 (the app still functions) but materially hurt a
Spanish deployment and should be fixed before release — together with the broken root `db:*`
scripts, the two env-tinged test failures, and the app-wide CSP image block. The app itself
is **structurally stable**: all 47 staff routes load 200 with no crashes, blank screens, or
combined-filter errors.
