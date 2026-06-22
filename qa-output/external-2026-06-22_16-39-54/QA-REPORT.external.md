# QA Audit Report (external tooling)

- **Mode:** default (shallow) **+ deep interaction-driven follow-up** — see the **Deep pass** addendum at the bottom
- **Branch / commit:** `feat/skill-qa` @ `7b0e4f15`
- **Run finished:** 2026-06-22 16:39:54 (local); deep pass appended later same session
- **App under test:** `@ga10/web` on http://localhost:3650 (live dev server); Postgres `ga10-postgres` healthy on :5433
- **Verdict:** ⛔ **BLOCKED** — **5× P0** total (2 found shallow, **3 more found only by the deep pass**)

> **Read the Deep pass addendum.** The shallow pass below verified *that the app loads*; the deep pass verified *that it works* (CRUD round-trips, combined-filter result-sets, real submit validation, anonymous flows). The most severe issues — **3 P0s in the Forms module** (submit 500 on invalid input, public submit with no server validation, anonymous form flow unreachable) — were **invisible to the shallow pass**. The deep pass also **refuted 3 shallow findings** (officeId-dropped, catalogs perpetual-spinner, alerts seed-drift) as false alarms or test bugs.

The 2 shallow P0s are both in the **API contract** layer and share a root cause (zod version skew). Page loads, responsive, error pages, and auth are healthy — no crashes, no auth bypass — but see Forms in the addendum.

## Tool coverage
| Tool | Layer | Installed? | Ran? |
| --- | --- | --- | --- |
| DBHub MCP (`@bytebase/dbhub`) | DB | **no** (not in `.mcp.json`) | **no** — skipped |
| `api-contract-validator` | Functional | yes | yes |
| `playwright-api` | Functional | yes | yes |
| `vitest-testing` | Functional | yes | partial (suite aborted before clean summary — see F-VIT) |
| `playwright-e2e` (local, UX + adversarial UI) | UX/UI | yes | yes (smoke subset, 5 specs) + live Playwright-MCP pass |

> **DB layer not covered.** `.mcp.json` configures only the Playwright MCP — DBHub is **not** wired in (no `--dsn ${DATABASE_URL}` server, no `mcp__dbhub__*` tools loaded). Per this skill's rules I did **not** substitute native Prisma tooling, so the DB layer has **zero external coverage** this run. See *Not run / skipped*.

## Summary
| Layer | P0 | P1 | P2 |
| --- | --- | --- | --- |
| DB | — | — | — (skipped) |
| Functional | 2 | 4 | 4 |
| UX | 0 | 2 | 5 |
| UI | 0 | 3 | 2 |

---

## 1. DB

**Not run.** DBHub MCP is not configured in `.mcp.json` (only the Playwright MCP is). No native fallback was used. See *Not run / skipped*.

---

## 2. Functional

### P0
- **[P0] `generate:openapi` crashes — OpenAPI spec cannot be regenerated and `prebuild`/`next build` fails** — via `api-contract-validator` (independently re-confirmed). `pnpm --filter @ga10/web generate:openapi` exits **1** with `TypeError: zodSchema.openapi is not a function` when registering `customQueryDefinitionSchema` from `@ga10/shared`. Root cause: **three zod copies coexist** in `node_modules/.pnpm` (`zod@3.23.8`, `3.25.76`, `4.4.1`); `extendZodWithOpenApi(z)` only patches the web app's zod prototype, and zod-to-openapi v7 is incompatible with zod 4. The script is wired into `prebuild` (`apps/web/package.json:26`), so a production build fails at the prebuild step. Verified: exit 1, committed `public/openapi.json` SHA unchanged (crash is before the write). — `apps/web/scripts/generate-openapi.ts:383`
- **[P0] `GET /api/search` documented contract does not match the implementation** — via `api-contract-validator`. Spec documents `GET /api/search?{q,limit,entityTypes,officeId}` → `{results:[…]}`. Reality: the GET handler is a command-palette quick-search reading `q` + **`types`** (not `entityTypes`) and returning `{beneficiaries,documents,forms,reports,offices,users}` — a different shape. The `{results}` semantic search is actually **`POST /api/search`** (body `semanticSearchSchema`) and is **undocumented**. A consumer coding to the spec breaks. — `apps/web/src/app/api/search/route.ts:74`

### P1
- **[P1] Phantom documented endpoints — 404 at the documented paths** — via `api-contract-validator`. `GET/POST /api/offices` + `PUT/DELETE /api/offices/{id}` (real path: `/api/admin/offices[/{id}]`, and it returns an office *tree*, not `{rows}`); `POST /api/reports` (real: `/api/reports/generate`); `GET /api/reports/query-builder/*` (4 ops — real: `/api/reports/queries` + `/api/reports/prisma-models`); `POST /api/reports/ai/suggest-relations` (no such route). — `apps/web/scripts/generate-openapi.ts:211-493`
- **[P1] Gross coverage drift — committed contract is stale/incomplete** — via `api-contract-validator`. Spec documents **26 operations**; the repo has **565** `route.ts` handlers under `apps/web/src/app/api/**`. ~539 handlers are undocumented (`beneficiaries/[id]/*`, `admin/*`, `portal/*`, datasources, subscriptions, broadcasting, AI import, export, bulk…). `openapi.json` cannot be treated as the source of truth. — `apps/web/public/openapi.json`
- **[P1] Combined-filter param under-specified and inconsistent (`/api/beneficiaries`)** — via `api-contract-validator`. Generic advanced `filter` is typed as a bare `string` with no contract that it is base64(JSON of `FilterGroupDto[]`), so a consumer cannot build a valid value from the spec. The named `officeId` filter is **silently dropped** — the service sets `officeId: undefined` and only feeds it into office-scope narrowing, so the documented `officeId` query filter does not behave as plain equality. AND-combination of named + advanced filters is undocumented. — `apps/web/src/server/services/beneficiary.service.ts:126-136`
- **[P1] 4 unit tests fail — `session-channel` cross-tab broadcasts** — via `vitest-testing`. `src/lib/auth/session-channel.test.ts` (4/4 fail): "broadcasts `session_started`/`session_ended` to other tabs", "no echo loop", "throttles a burst". Assertions `expected [] to deep equally contain { type: 'session_started' }` etc. — `BroadcastChannel` messages are not delivered in the jsdom env. **Needs triage:** likely a jsdom/`BroadcastChannel` environment limitation rather than an app regression, but the tests are red and should be quarantined or fixed. — `src/lib/auth/session-channel.test.ts:40-64`

### P2
- **[P2] No `operationId` on any documented operation** — via `api-contract-validator`. Blocks client-SDK codegen and stable test references. — `apps/web/public/openapi.json` (all 26 ops)
- **[P2] `withListHandler` collapses repeated query keys** — via `api-contract-validator`. `Object.fromEntries(searchParams)` keeps only the last value of any repeated key — latent hazard if an array query param is ever added (and `semanticSearchSchema.entityTypes` is an array yet wrongly documented as a GET query param — see the search P0). — `apps/web/src/server/http/list-handler.ts:19`
- **[P2] QA-harness: `e2e` Playwright project's persisted `storageState` masks unauthenticated API tests** — via `playwright-api`. New API specs run under `--project=e2e` inherit `e2e/.auth/admin.json`, so "unauthenticated" requests silently run as superadmin and return 200, masking real auth-bypass regressions. Any unauth API spec must force `storageState: { cookies: [], origins: [] }`. — `apps/web/playwright.config.ts:36`
- **[P2] QA-harness: `vitest run` aborts before a clean summary** — via `vitest-testing`. The run died on unhandled worker-RPC timeouts (`Timeout calling "onTaskUpdate" / "snapshotSaved" / "fetch"`) under a **570k-line flood** of jsdom `Could not parse CSS stylesheet` errors (PrimeReact `@layer` blocks jsdom can't parse). ~438 tests passed before the abort. **4 files errored as crash casualties, NOT real failures** (`alert-list-client.test.tsx`, `PreviewDrawer.test.tsx`, `ModalFormShell.test.tsx`, `useNotificationSocket.test.ts` — each `Timeout calling "fetch"`). Note: Vitest ran concurrently with 3 e2e agents + a browser during this audit, so CPU contention likely contributed — **recommend an isolated re-run** to confirm whether the abort reproduces. — env / `apps/web/vitest.setup.ts`

> **Live API probes were clean (`playwright-api`).** Auth: correct creds → 200 + httpOnly `ga10_token`/`ga10_refresh`/`ga10_csrf`; wrong creds → 401; missing field → 400. Authenticated GETs (`/api/auth/me`, `/api/beneficiaries`, `/api/catalogs`, `/api/reports/templates`, `/api/admin/system-settings`) → 200 JSON. Bad input (`?limit=abc`, `?limit=99999`) → 400 JSON, never 500. Unauthenticated protected endpoints → 401 (confirmed via empty cookie jar + direct curl). The committed `openapi.json` is also **structurally valid** (all 13 `$ref`s resolve, every param has a schema, every op has a response).

---

## 3. UX

### P1
- **[P1] Beneficiaries "Add" does not navigate to a new-record URL** — via `playwright-e2e`. Clicking the "Add beneficiary" link left the URL at `/beneficiaries` through 15 retries (assertion `toHaveURL(/\/beneficiaries\/(new|create)/)`). Borderline: likely the Modal-Forms intercepting/parallel-route (`@modal`) pattern keeps the URL by design, so this may be a test assumption rather than a real dead-end — but flagged for confirmation that the create flow opens. Evidence: `e2e-fail-beneficiaries-new-form-nav.png`. — `e2e/beneficiaries.spec.ts:14`
- **[P1] Alerts list suite blocked (10 tests) — seed-data drift** — via `playwright-e2e`. The `/admin/alerts` page renders fine (8 alerts, filters, search, create button, infinite scroll), but every test gates on a hard-coded title "Quarterly compliance review begins Monday" while the live DB has faker/Latin titles ("Cohaero consectetur…"). Root cause = test fixture vs `prisma/seed-alerts.ts` mismatch, **not an app defect** — but it red-bars the whole suite. Evidence: `e2e-fail-alerts-list-seeded-title.png`, `e2e-fail-alerts-create-modal.png`, `e2e-fail-alerts-detail-modal.png`. — `e2e/alerts.spec.ts:33`

### P2
- **[P2] Catalogs list stuck on a "Loading…" spinner on cold compile** — via `playwright-e2e`. `/admin/catalogs` snapshot at assertion time was just `progressbar "Loading…"` — no rows, no empty-state. Mostly a missing-wait in the test, but indicates the catalogs list is slow to resolve its rows/empty-state on first (turbopack cold) hit. Evidence: `e2e-fail-catalogs-loading-spinner.png`. — `e2e/catalogs.spec.ts:14`
- **[P2] `[TODO]` placeholder strings are user-visible** — via live Playwright-MCP. Header search reads "**[TODO] Search…**"; also "[TODO] Help & support", tooltip "[TODO] Ask the assistant ⌘J", aria-label "[TODO] Open AI assistant (⌘J)" (button also `disabled`). Untranslated/placeholder i18n leaking to the UI. Evidence: `mcp-qa-dashboard.png`.
- **[P2] Mixed EN/ES UI under the Spanish locale** — via live Playwright-MCP. Chrome is Spanish ("Panel", "Ver", "Editar", "Añadir beneficiario") but sidebar items, dashboard widget titles and **data-table column headers** render in English ("Dashboard", "Beneficiaries", "Documents", "Name", "Email", "Username", "Case code", "Case type", "Risk") — and mobile card field labels too ("Status", "Gender", "Grade", "Birth date", "Office", "Tags", "Created"). Untranslated keys. Evidence: `mcp-qa-dashboard.png`, `mcp-qa-beneficiaries.png`, `mcp-qa-beneficiaries-mobile.png`.
- **[P2] 404 / not-found page is English-only under the ES locale** — via live Playwright-MCP. `/this-route-does-not-exist-qa` renders "404 / Page not found / The page you're looking for doesn't exist or has been moved. / Go to dashboard" — not localized. (Functionally correct: the 404 renders and links home.)
- **[P2] PWA "Instalar Gallium" install prompt re-appears after "Ahora no" and overlaps content** — via live Playwright-MCP. Clicking "Ahora no" on the dashboard dismisses it, but it re-renders on the next route (`/beneficiaries`), and it overlaps the "Beneficiaries by office" chart widget and table rows. Only "No volver a mostrar" appears to persist. Evidence: `mcp-qa-dashboard.png`, `mcp-qa-beneficiaries.png`.

---

## 4. UI

### P1
- **[P1] User avatar is CSP-blocked on every authenticated page** — via live Playwright-MCP. The avatar resolves to a MinIO presigned URL on `http://localhost:9200/ga10-dms/…`, but the page CSP `img-src 'self' data: blob: https:` allows only `https:` — so the `http://` localhost image is blocked and the avatar falls back to initials ("N"). Console: *"violates the following Content Security Policy directive: img-src 'self' data: blob: https:"* (×4 per load). Secondary oddity: the stored object key is a **double-wrapped URL** — `ga10-dms/https%3A//i.pravatar.cc/150%3Fu%3D…` (seed/storage layering). In prod (https MinIO) the CSP block may not occur, but the `http:` scheme gap and double-wrapped key are real. Evidence: console violations + `mcp-qa-dashboard.png` (initials fallback).
- **[P1] Beneficiaries search input exposes role `textbox`, not `searchbox`** — via `playwright-e2e`. `getByRole('searchbox', { name: 'Search' })` never resolves; the element is a `textbox "Search"` (placeholder "Search…", no `type="search"`). A11y-role / semantics gap (and brittle for assistive tech expecting a searchbox). Evidence: `e2e-fail-beneficiaries-list-searchbox.png`, `e2e-fail-beneficiaries-search.png`. — `e2e/beneficiaries.spec.ts:6,54`
- **[P1] Beneficiary create form: password field's accessible name collides with the "Show password" toggle** — via `playwright-e2e`. `getByLabel(/password/i)` matches the `<svg role="switch" aria-label="Show Password">` toggle, not the input (`fill()` throws "Element is not an `<input>`"). The show-password control shares the "password" accessible name — an a11y/labelling ambiguity affecting any label-based interaction. Evidence: `e2e-fail-beneficiaries-create.png`. — `e2e/beneficiaries.spec.ts:38`

### P2
- **[P2] Sidebar nav labels truncated with hyphens in the icon rail** — via live Playwright-MCP. Collapsed sidebar shows "Operacio-", "Herramie-", "Administ-" (clipped "Operaciones", "Herramientas", "Administración"). Evidence: `mcp-qa-dashboard.png`.
- **[P2] Mobile (390px) header crowding** — via live Playwright-MCP. On the beneficiaries page at 390px the "Exportar listado" / "Añadir beneficiario" buttons crowd/overlap the "Beneficiarios" page title. Otherwise the table→card responsive collapse is clean. Evidence: `mcp-qa-beneficiaries-mobile.png`.

---

## Not run / skipped
- **DBHub MCP (`@bytebase/dbhub`)** — DB layer — **not installed**: `.mcp.json` configures only the Playwright MCP; no DBHub server / `DATABASE_URL` DSN wired, no `mcp__dbhub__*` tools loaded. No native Prisma fallback used (skill rule). **The entire DB layer is uncovered this run.** To enable: add a `dbhub` server to `.mcp.json` with `--dsn ${DATABASE_URL}` (local/staging only) and restart Claude Code.
- **database-integrity / drizzle-orm-testing** — DB — no equivalent in the qaskills directory; drizzle is N/A (this project uses Prisma). Expected skip.
- **ui-test adversarial (Browserbase)** — UI — intentionally out of scope (2026-06-22 decision): local `playwright-e2e` covers adversarial UI on Chromium/Firefox/WebKit. Not a coverage gap.
- **Cross-browser matrix (firefox/webkit/mobile) & full 481-test e2e suite** — only a chromium **smoke subset** (5 specs / navigation-smoke + auth + beneficiaries + catalogs + alerts) was run to fit the budget; the full matrix and visual-baseline/offline/portal suites were not exercised this run.
- **Tooling note:** the Playwright **chromium binary was not installed** — the e2e and API stages first hard-failed (`Executable doesn't exist … chrome-headless-shell`) until `pnpm exec playwright install chromium` was run. Relevant for CI repeatability; not an app defect.

---

## Notes for the native-vs-external diff
- **External-only classes this run:** OpenAPI contract drift / phantom endpoints / generator crash (`api-contract-validator`); live-runtime auth + 4xx-not-500 behavior (`playwright-api`); adversarial live-UI states — CSP-blocked avatars, `[TODO]` strings, mixed-locale rendering, PWA-prompt overlap (Playwright-MCP). A static native gate is unlikely to catch the runtime CSP block or the live mixed-i18n.
- **Likely both / native-stronger:** the zod-version skew (P0) is a dependency-graph problem a native `knip`/typecheck/`pnpm why zod` pass would also surface; the session-channel unit failures show in any `vitest run`.
- **Coverage gap to close:** the DB layer had **no** external coverage (DBHub absent). If `QA-REPORT.native.md` exercised the DB (Prisma/migrations), that whole layer is external-blind until DBHub is wired.

---
---

# Deep pass (interaction-driven) — addendum

**Why:** the shallow pass above was page-load + status-code depth and missed real behavior (it even raised a false filter P1). This addendum re-audited the 5 core modules **interaction-first**: CRUD round-trips, **combined filters verified against the actual result-set** (not the HTTP status), real submit validation (valid + invalid payloads), and anonymous flows. Method: 5 parallel module agents driving `playwright-api` (own `APIRequestContext`) + a focused `playwright-e2e` journey each, plus a hands-on API repro of the filter bug. All temp specs/records cleaned up; screenshots in `deep/`. No commits.

## Deep-pass summary
| Module | P0 | P1 | P2 | Headline |
| --- | --- | --- | --- | --- |
| **Forms / form-engine** | **3** | 0 | 1 | submit 500 on invalid; public submit unvalidated; anon flow unreachable |
| **Reports** | 0 | **1** | 1 | `super_admin` role-name mismatch → empty reports for the primary admin |
| **Beneficiaries** | 0 | 0 | 6 | filters/CRUD solid; only silent-degradation polish nits |
| **Admin** (offices/users/alerts/settings) | 0 | 0 | 2 | combined filters correct; modal double-×; no role filter |
| **Catalogs** | 0 | 0 | 2 | cascade correct; slow first paint (not a hang) |

## Shallow findings the deep pass CORRECTED (important)
- **REFUTED — "`officeId` silently dropped" (was shallow Functional P1).** `beneficiary.service.ts:135` does set `officeId: undefined`, but `:136` routes the requested office through `narrowOfficeScope(scope, query.officeId) → officeIds`, applied as `where.officeId IN [...]`. Live proof: `officeId=north`→13 rows (all north), `officeId=south`→12 (all south), the two sets **disjoint**, non-existent id→0. The filter works. **Downgrade that P1 to nothing.**
- **REFUTED — "catalogs perpetual Loading… spinner" (was shallow UX P2).** The list always resolves to 41 nodes; warm 2.3–5.9s, cold-compile once ~49s. The shallow e2e read the snapshot too early. Reclassified to **P2 slow-first-paint** (recommend a `loading.tsx` skeleton), not a hang.
- **REFUTED — "alerts suite seed drift" as an app defect.** It was a **test-fixture** bug (spec hard-codes a title; DB has faker titles). The alerts list, filters, and combined-filter narrowing all work correctly against real data.
- **REFUTED — "modal-under-table" risk.** Admin alert modal stacking is correct (`p-dialog-mask`, `z-index:1101`, covers viewport). The real modal issue is cosmetic (double-×, below).

## 1. Forms / form-engine — 3× P0
- **[P0] Functional — Authed submit returns 500 on every invalid payload** (should be 400 + field errors). `POST /api/form-engine/submit`: missing-required / wrong-type / unknown-field → **500 `internal`**. A `ZodError` from `buildResponseSchema` (`@ga10/shared`) escapes the `e instanceof z.ZodError` guard across the transpiled package boundary and falls through to the generic 500; a `ValidationError`/`400 invalid` is never produced. Field-error contract + renderer `externalErrors` highlighting are dead. (Data is rejected, just wrongly.) — `apps/web/src/server/services/form-engine/submit.service.ts:96-104` → `with-auth.ts:136`. **Same class as the shallow OpenAPI P0** (cross-package zod `instanceof` boundary; here zod versions even match).
- **[P0] Functional/Security — Public token submit has NO server-side validation.** `POST /api/forms/public/[token]` with `values:{ email:12345, junk_field:"…" }` (required missing, wrong type, unknown field) → **200, persisted verbatim**. `submitStandaloneSchema` only validates `values: z.record(z.string(), z.unknown())`; no `buildResponseSchema` re-check (unlike the authed path). Validation is client-only → bypassable with the token. — `apps/web/src/server/http/schemas/standalone-forms.ts:68-72`; `standalone-forms.service.ts:418-426`.
- **[P0] Functional/UX — The anonymous public-form flow is unreachable.** `/f/[token]` and `/api/forms/public/[token]` aren't in middleware `PUBLIC_PATHS`, so a real anonymous recipient gets **401 "Form unavailable / unauthorized"** (the page fetches with `credentials:'omit'`). The single-use-link flow — the whole point of standalone forms — can't work. (The deep API tests only passed because the Playwright context carried admin cookies; the agent caught its own false-positive.) — `apps/web/src/middleware.ts:81-123` (gate `:269-272`, matcher `:281-283`). Evidence: `deep/forms-anon-deadend.png`.
- **[P2] Test-debt — forms-runtime e2e always `test.skip`.** `e2e/form-engine-runtime.spec.ts:19,45` reads `list.forms` but `GET /api/forms/definitions` returns `{ items }`, so resolve/submit/analytics are never exercised. — `form.service.ts:48-65`.

## 2. Reports — 1× P1
- **[P1] Functional — `super_admin` role-name mismatch silently empties report data for the canonical admin.** `office-scope.ts:43` `isAdminUser()` matches `['admin','superadmin']`, but the seeded role name is **`super_admin`** (underscore). So `superadmin@ga10.com` (the login default) is office-scoped to HQ (no beneficiaries): `beneficiary-list` preview returns **0 rows as superadmin vs 25 as `admin@ga10.com`**; `beneficiary-detail` would throw `office_access_denied`. Generate still returns 200 + a **valid-but-empty PDF**. Borderline P0; downgraded because data is correct for the real `admin` role and RLS is intact. — `apps/web/src/server/reports/office-scope.ts:43`. (Note: a **different** code path from the beneficiaries list, which scopes superadmin correctly — hence no contradiction.)
- **[P2] Coverage gap — async/signed backend generation (BullMQ job → poll `status/{jobId}`) not verified end-to-end** (needs a real beneficiary id + the Docker worker running). `constancia` correctly 400s on a missing param before reaching the queue. — `report-generate.service.ts:276`.
- **Verified-good:** generate round-trip produces real `%PDF-` bytes (demo-public, roster); combined datasource params narrow correctly; bad input → 404/400 JSON never 500; unauth generate → 401; CSRF → 403.

## 3. Beneficiaries — 0 P0/P1 (filters & CRUD solid; the "filter error" is real but P2)
The advanced FilterBuilder and named filters **work** for whitelisted fields, on both API and UI (e.g. `Status=Active AND Office contains North` → 12 rows, 0 violations, 12 "Active" badges; `deep/benef-filtered.png`). CRUD round-trip, validation edges (all 400 never 500), and auth/CSRF all PASS. The genuine issues are **silent-degradation** nits:
- **[P2] Functional — Malformed advanced `filter` is silently swallowed → full (scope-limited) list, 200, no 4xx.** `decodeFilterParam` catches any decode/parse error and returns `undefined`. A client can't tell its filter was ignored. Evidence: `?filter=%%%notbase64%%%`→200; valid-base64-garbage-JSON→200. — `apps/web/src/server/http/schemas/list-query.ts:68-78`.
- **[P2] Functional — A condition on a NON-whitelisted field is silently dropped, even inside a combined AND group → broader (wrong) result, 200.** Reproduced via raw API: `status=active AND riskLevelCt=high` → **22 rows (= just active)**; `riskLevelCt=high` alone → 25 (all). The allowlist (`filter-groups.ts:91`, `BENEFICIARY_FILTER_FIELDS` `beneficiary.repository.ts:39-53`) intentionally drops unknown fields (good security — arbitrary fields cause no injection/500), but it does so **silently with no error**. **API-only** today (the UI FilterBuilder only offers whitelisted fields), which is why this is P2, not the P1 the shallow pass would have implied — but it becomes user-facing the moment the UI exposes a non-config field. — `filter-groups.ts:91`.
- **[P2] Functional — `sort` by a non-whitelisted field is silently ignored, not rejected.** `sort=password:desc` passes the regex and falls back to default `createdAt` order instead of 400 (no leak — `password` isn't selected). Inconsistent with strictness elsewhere. — `list-query.ts:48-50` + `beneficiary.repository.ts:24-36`.
- **[P2] UX — Displayed columns aren't all filterable/sortable.** The table shows **Risk** (`riskLevelCt`) and **Case status**, but neither is in `BENEFICIARY_FILTER_FIELDS`/`BENEFICIARY_SORT_FIELDS` — you can see a column you can't filter or sort by.
- **[P2] Inconsistency — Office is REQUIRED in the create form but OPTIONAL in the API.** `beneficiary-form-schema.ts:47` (`required:true`) vs `beneficiary.ts:25` (optional); the service/repo support office-less beneficiaries. UI forbids what the API allows. — `apps/web/src/components/beneficiaries/beneficiary-form-schema.ts:47`.
- **[P2] Test-debt — `e2e/beneficiaries.spec.ts` search selector wrong.** Uses `getByRole('searchbox',{name:'Search'})` but the desktop SearchBox is `type="text"` (role `textbox`); only the mobile variant is `type="search"`. (This is the same item the shallow pass flagged as a "P1 a11y" — deep view shows it's primarily test-debt; the desktop input is an intentional `type=text`.) — `apps/web/src/components/DataBrowser/toolbar/SearchBox.tsx:39`.

## 4. Admin — 0 P0/P1
- **Combined filters verified by result-set:** Users `status=active & search=Aisha`→1 row (both hold); advanced `emailVerified eq true` + search→all rows satisfy both. Alerts `type=2 & priority=2 & sent=false`→4 rows (all three hold). The `emailVerified` advanced filter **works** because it IS whitelisted — confirming the beneficiaries silent-drop pattern is config-specific.
- **[P2] UI — Alerts create/detail/edit modal renders a redundant close button + ~50px empty header band.** `AppDialog` (PrimeReact `Dialog`) has no `header` but `closable` defaults true, so it paints its own empty header + `×` on top of the modal's own `g-modal-head` title + `×` → two `×`. — `apps/web/src/components/ui/AppDialog.tsx:111-113` + `alerts/alert-list-client.tsx:724-738`. Evidence: `deep/admin-alerts-create-modal.png`.
- **[P2] Functional/UX — Users list cannot be filtered by role.** No `role` query param; `USER_FILTER_FIELDS` omits the m2m `roles` relation and the column is `sortable:false`. By design, but a real slice-by-role gap. — `admin-user.repository.ts:32-40`.
- **Verified-good:** super_admin gate on system-settings (double-gated on writes), CSRF 403, offices tree structurally sound (1 root → 5 children, every child's `officeDependencyId` = parent id), settings round-trip reverted cleanly, all edge cases 400-not-500.

## 5. Catalogs — 0 P0/P1
- **Cascade correct:** continents→countries→cities→cantons returns only true children at every level (concrete ids verified); all 3 negative tests (mismatched/foreign parent) → empty-200, no wrong-parent leakage, no 500 (`catalog.repository.ts:286-301`). CRUD round-trip clean (read-after-delete 404); edge cases 4xx-not-500.
- **[P2] UX — Slow first paint of the catalog list** (warm 2.3–5.9s, cold-compile ~49s) while `/api/catalogs` itself returns 200/41 quickly — the cost is dev-server route compile, not the query. Recommend a route-level `loading.tsx`/skeleton. — `CatalogTree.tsx:200-203`. Evidence: `deep/catalog-list-resolved.png`.
- **[P2] UI — Avatar CSP block** (re-confirmed here too, see cross-cutting).

## Cross-cutting themes (appear across modules)
- **Avatar CSP block (P2)** — independently observed by the live-MCP pass **and** the catalogs **and** beneficiaries agents (3×). MinIO presigned avatar URL is `http://localhost:9200/…` but CSP `img-src 'self' data: blob: https:` allows only https → broken avatar + 4 console errors on every authed page. Likely dev-only (prod MinIO over https), but the http-scheme gap is real.
- **`super_admin` vs `superadmin` string mismatch** — the seeded role name is `super_admin`, but `office-scope.ts:43` checks `superadmin`. Audit any other place that string-matches role names; the canonical admin account may be mis-scoped elsewhere.
- **Cross-package zod `instanceof` boundary** — the Forms authed-submit 500 (P0) and the OpenAPI generator crash (P0) are the **same failure class**: a zod object thrown/checked across the `@ga10/shared` ↔ `@ga10/web` boundary fails `instanceof`. Worth a single structural fix (shared zod singleton / error mapping that doesn't rely on `instanceof`).

## Deep-pass coverage / honesty notes
- Modules audited deep: beneficiaries, reports, catalogs, forms, admin (offices/users/alerts/settings). **Not** deep-audited: DMS, inbox, insights, library, address-book, consent, sync/offline, AI assistant, portal — a deep pass on those would likely surface more (Forms shows how much hides below page-load).
- The async/signed **report generation** path and the **Docker worker** queues were not exercised end-to-end.
- DB layer still **uncovered** (DBHub absent) — unchanged from the shallow pass.
- `super_admin`-scoping means some "0 rows as superadmin" observations are role-name artifacts, not empty data — always cross-check with `admin@ga10.com`.
