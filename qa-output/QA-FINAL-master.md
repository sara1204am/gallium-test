# QA Audit — FINAL consolidated master report

Union of **all** findings from both audits, de-duplicated and detailed.

- **Branch / commit:** `feat/skill-qa` @ `7b0e4f15`
- **Sources:** `native-2026-06-22_17-07-40/QA-REPORT.native.md` · `external-2026-06-22_16-39-54/QA-REPORT.external.md` (shallow + deep) · `COMPARISON.native-vs-external.md`
- **Verdict:** ⛔ **BLOCKED — union of 6 distinct P0s** (none shared between the two audits)
- **Source tags:** `[N]` native · `[E]` external · `[N+E]` both · `🔬` external deep interaction pass
- **Completeness caveat:** native's Functional row is **pre-deep** (its multi-agent code audit `wg9ltzo2t` was still running at report time); some `[E]🔬` Forms items may converge once it lands. External ran **no Static/DB** stage (DBHub absent), so all Static/DB findings are native-only.

## Severity tally (union, de-duplicated)
| Layer | P0 | P1 | P2 |
| --- | --- | --- | --- |
| Static | 1 | 1 | 3 |
| DB | 0 | 1 | 2 |
| Functional — Contract | 2 | 2 | 2 |
| Functional — Forms | 3 | 0 | 1 |
| Functional — Reports | 0 | 1 | 1 |
| Functional — Beneficiaries (filters/CRUD) | 0 | 0 | 5 |
| Functional — Admin / Catalogs | 0 | 0 | 1 |
| Functional — Unit tests | 0 | 2 | 1 |
| UX | 0 | 2 | ~10 |
| UI | 0 | 0 | ~5 |
| **Total** | **6** | **9** | **~31** |

---

## 0. The 6 P0 blockers (union — fix before ship)
| # | P0 | Source | Evidence / file:line |
| --- | --- | --- | --- |
| 1 | `pnpm typecheck` — 98 errors: duplicate **ioredis** (`apps/web/node_modules/ioredis` vs bullmq's nested copy) makes every BullMQ `connection: Redis` fail | `[N]` | `typecheck-errors.txt`; e.g. `src/server/queues/contact-followup-score.queue.ts:11` |
| 2 | `generate:openapi` **crashes** (`TypeError: zodSchema.openapi is not a function`; triple **zod** install 3.23.8/3.25.76/4.4.1) → wired into `prebuild` so `next build` fails | `[E]` (re-confirmed exit 1) | `apps/web/scripts/generate-openapi.ts:383`; `package.json:26` |
| 3 | `GET /api/search` documented contract ≠ implementation (GET uses `types` not `entityTypes`, returns `{beneficiaries,…}` not `{results}`; the `{results}` semantic search is an **undocumented POST**) | `[E]` | `apps/web/src/app/api/search/route.ts:74` |
| 4 | Forms **authed submit returns 500** on every invalid payload (should be 400+field errors) — `ZodError` escapes the `instanceof` guard across the `@ga10/shared` boundary | `[E]🔬` | `submit.service.ts:96-104` → `with-auth.ts:136` |
| 5 | Forms **public token submit has NO server-side validation** — `{email:12345, junk:…}` → 200 persisted; bypassable with the token | `[E]🔬` | `standalone-forms.ts:68-72`; `standalone-forms.service.ts:418-426` |
| 6 | Forms **anonymous `/f/[token]` flow unreachable** — middleware doesn't allowlist `/f` or `/api/forms/public` → 401 for real recipients; the single-use-link feature can't work | `[E]🔬` | `apps/web/src/middleware.ts:81-123` |

> **Root-cause clustering:** #1 + #2 are the same class — **broken pnpm dependency dedup** (ioredis ×2, zod ×3; `pnpm.overrides` not deduping nested copies). #2 + #4 are the same class — **cross-package zod `instanceof` boundary** failing between `@ga10/shared` and `@ga10/web`. Two structural fixes (dedupe + don't rely on cross-package `instanceof`) clear **four** of the six P0s.

---

## 1. Static  `[N]` *(external ran no static stage)*
- **[P0] `typecheck` — 98 errors / ~80 files (duplicate ioredis/bullmq).** See P0 #1. `pnpm.overrides` ioredis pin doesn't dedupe bullmq's nested copy. Hits route handlers, every `src/server/queues/*.queue.ts`, services, schedulers. — `typecheck-errors.txt`
- **[P1] `lint` — 8 errors**, all `a11y/noSvgWithoutTitle` on static SVGs (`public/favicon.svg`, `public/flags/4x3/*.svg`). Decorative; error-level per rubric. — `lint-errors.txt`
- **[P2] `lint` — 1342 warnings + 256 infos**; `biome.json` `$schema` 2.4.15 vs CLI 2.5.0; deprecated `recommended`; `noImportantStyles`/`noConsole`/`noNonNullAssertion`/…
- **[P2] `format:check` fails (exit 2)** — prettier parse errors on non-source files swept by the `**/*.md` glob.
- **[P2] `doctor:json` cannot run on Windows** — `ERR_UNSUPPORTED_ESM_URL_SCHEME 'd:'`: `scripts/ga10-doctor` passes a raw `D:\…` path to `import()` instead of a `file://` URL. **Whole doctor stage skipped.**

## 2. DB  `[N]` *(external had no DBHub → DB layer external-blind)*
- **[P1] Root `db:*` scripts broken on pnpm 9.15.** `db:seed/reset/migrate/studio` run `pnpm --filter @ga10/web prisma <cmd>` **without `exec`** → "None of the selected packages has a 'prisma' script". With **no `prisma.seed`** config, `migrate reset` doesn't auto-seed → **fresh setup ends up unseeded**. Correct call: `pnpm --filter @ga10/web db:seed`. — root `package.json:24`
- **[P2] The audit's own drift check (`scripts/qa-audit/db-checks.mjs`) is a no-op** — computes `--shadow-database-url` from `process.env.DATABASE_URL` in the parent process (never loads `.env`) → empty URL → "drift not checked". Drift had to be run manually. — `scripts/qa-audit/db-checks.mjs:73`
- **[P2] 36 data-losing DDL statements** across migrations (DROP TABLE/COLUMN) — all **intentional** historical refactors; surfaced for review. — `db-checks.json`
- **✅ DB core healthy:** `prisma validate` ✓; drift = none (manual shadow-DB check); **122 migrations apply clean**; seed → 7 users, 25 beneficiaries, catalogs, 100 library, 100 alerts, 53 indicators, 1718 measurements.

## 3. Functional — API Contract  `[E]`
- **[P0] `generate:openapi` crash** → breaks build. See P0 #2.
- **[P0] `/api/search` contract ≠ impl.** See P0 #3.
- **[P1] Phantom documented endpoints — 404 at documented paths:** `/api/offices*` (real: `/api/admin/offices`), `POST /api/reports` (real: `/api/reports/generate`), `/api/reports/query-builder/*` (real: `/api/reports/queries` + `/prisma-models`), `POST /api/reports/ai/suggest-relations` (nonexistent). — `generate-openapi.ts:211-493`
- **[P1] Gross coverage drift:** spec documents **26 operations**; repo has **565** `route.ts` handlers (~539 undocumented). `openapi.json` is not the source of truth. — `apps/web/public/openapi.json`
- **[P2] No `operationId`** on any of the 26 documented ops (blocks SDK codegen / stable test refs).
- **[P2] `withListHandler` collapses repeated query keys** (`Object.fromEntries(searchParams)`) — latent array-param hazard. — `list-handler.ts:19`
- **✅** OpenAPI doc is structurally valid (all 13 `$ref`s resolve, every param has a schema, every op has a response).

## 4. Functional — Forms / form-engine  `[E]🔬`  *(3× P0 — external's biggest contribution)*
- **[P0] Authed submit 500 on every invalid payload.** See P0 #4. Field-error contract + renderer `externalErrors` highlighting dead. Edge cases that hit the route's own web-side `bodySchema` *are* caught (malformed JSON → 400, oversized formId → 400) — proving the 500 is specifically the shared-package zod boundary.
- **[P0] Public token submit has NO server-side validation.** See P0 #5.
- **[P0] Anonymous `/f/[token]` flow unreachable.** See P0 #6. Evidence: `deep/forms-anon-deadend.png`.
- **[P2] forms-runtime e2e always `test.skip`** — reads `list.forms` but `GET /api/forms/definitions` returns `{ items }` → resolve/submit/analytics never exercised. — `e2e/form-engine-runtime.spec.ts:19,45`
- **✅** Valid authed submit persists with `schemaVersion`; seed forms have well-formed `FormField[]`.

## 5. Functional — Reports  `[E]🔬`
- **[P1] `super_admin` role-name mismatch silently empties report data for the canonical admin.** `office-scope.ts:43` `isAdminUser()` matches `['admin','superadmin']` but the seeded role is `super_admin` → `superadmin@ga10.com` scoped to HQ (no beneficiaries): `beneficiary-list` preview **0 rows as superadmin vs 25 as `admin@…`**; `beneficiary-detail` throws `office_access_denied`. Generate still 200 + **valid-but-empty PDF**. Borderline P0. — `apps/web/src/server/reports/office-scope.ts:43`
- **[P2] Async/signed generation (BullMQ job → poll `status/{jobId}`) not verified end-to-end** (needs real beneficiary id + Docker worker). — `report-generate.service.ts:276`
- **✅** Generate round-trip produces real `%PDF-` bytes (demo-public, roster); combined datasource params narrow correctly; bad input → 404/400 not 500; unauth → 401; CSRF → 403.

## 6. Functional — Beneficiaries (filters / CRUD)  `[E]🔬` + `[N]` probe
**The reported "combined filters error the screen" does NOT reproduce as a crash** — `[N]` 21 permutations all 200; `[E]🔬` result-sets verified correct on API **and** UI (`Status=Active AND Office~North` → 12 rows, 0 violations; `deep/benef-filtered.png`). The shallow "officeId silently dropped" P1 was a **false alarm** (REFUTED): `beneficiary.service.ts:135-136` routes `officeId` through `narrowOfficeScope → officeIds` (north→13, south→12, disjoint, nonexistent→0). The real issues are **silent degradation**:
- **[P2] Malformed advanced `filter` swallowed → full (scope-limited) list, 200, no 4xx.** `decodeFilterParam` catches any parse/validation error → `undefined`. Client can't tell its filter was ignored. — `list-query.ts:68-78` *(Native saw the same code and rated it ✅ "fails safe" — see Divergence box.)*
- **[P2] A condition on a non-whitelisted field is silently dropped, even inside an AND group → broader/wrong result, 200.** Repro: `status=active AND riskLevelCt=high` → 22 (= just active). API-only today (UI offers only whitelisted fields). — `filter-groups.ts:91`; `beneficiary.repository.ts:39-53`
- **[P2] `sort` by a non-whitelisted field silently ignored, not 400** (`sort=password:desc` → default `createdAt` order; no leak). — `list-query.ts:48-50`
- **[P2] Displayed columns aren't all filterable/sortable** — table shows **Risk** (`riskLevelCt`) and **Case status**, neither in the filter/sort config.
- **[P2] Office REQUIRED in the create form but OPTIONAL in the API** — UI forbids what the API allows. — `beneficiary-form-schema.ts:47` vs `beneficiary.ts:25`
- **✅** CRUD round-trip (create→read→update→soft-delete→restore), validation edges all 400-never-500, auth 401 + CSRF 403.

> **⚖ Divergence (same fact, different judgment):** `decodeFilterParam` fails open silently. **Native** → ✅ "fails safe, bug doesn't reproduce." **External** → P2 "silent failure: broader wrong result with 200, no feedback." Both correct on behavior. **Resolution:** keep the allowlist (security) but **return a 4xx/warning when a condition is dropped.**

## 7. Functional — Admin & Catalogs  `[E]🔬`
- **[P2] Users list cannot be filtered by role** — no `role` param; `USER_FILTER_FIELDS` omits the m2m `roles`; column `sortable:false`. — `admin-user.repository.ts:32-40`
- **✅ Admin:** combined filters on users & alerts verified by result-set; super_admin gate (double-gated writes); CSRF 403; offices tree structurally sound (every child's `officeDependencyId` = parent id); edge cases 400-not-500. **Modal-under-table / modal-typography REFUTED** (stacking + type correct).
- **✅ Catalogs:** cascade correct at every level; 3 negative tests (mismatched/foreign parent) → empty-200, no leakage, no 500; CRUD clean; edge cases 4xx. **"Perpetual spinner" REFUTED** (see UX P2 slow-paint).

## 8. Functional — Unit tests  `[N+E]`
- **[P1] `session-channel.test.ts` 4× fail** `[N+E]` — `BroadcastChannel` messages not delivered in vitest/jsdom (env limitation or regression). — `src/lib/auth/session-channel.test.ts:40-64`
- **[P1] `with-auth.test.ts` 401 times out (5007 ms)** `[N]` — rate-limiter connects Redis `:6379` while `.env` sets `REDIS_URL=:6380` → `ECONNREFUSED`, retries, times out. Port mismatch (`REDIS_URL` ignored somewhere). — `unit-tests.txt`
- **[P2] jsdom `@layer` CSS noise** `[N+E]` — hundreds/thousands of `Could not parse CSS stylesheet` from PrimeReact `@layer`. **Native** ran clean (344 passed / 2 failed). **External's** run *aborted* on worker-RPC timeouts under the output flood (likely aggravated by concurrent audit load) — recommend an isolated re-run.
- **✅** `packages/shared` 22, `mcp-runtime` 1, `apps/worker` 9, `apps/web` 344 passed `[N]`.

## 9. UX  `[N+E]`
- **[P1] CSP blocks MinIO avatar app-wide** `[N+E]` — presigned URL `http://localhost:9200/…` vs CSP `img-src 'self' data: blob: https:` → console error + broken avatar on **all 47 routes** (`[N]`), 3× corroborated (`[E]`). Dev-config caveat (prod https), but logs on every page. *(Secondary: the stored object key is a double-wrapped URL `ga10-dms/https%3A//i.pravatar.cc/…`.)*
- **[P1] Broken i18n interpolation in a destructive dialog** `[N]` — `/admin/form-engine/workbench` "Delete form {name}" → `IntlError FORMATTING_ERROR` (var `name` not provided) and the key is `[NEEDS REVIEW]`. — `walk_admin_form-engine_workbench.png`
- **[P2] Widespread untranslated `[TODO]`/`[NEEDS REVIEW]` in `es` — whole modules** `[N]` (deep i18n): anonymizer **25**, consent **22**, form-engine **18**, ai **12**, workbench **12**, dms **10**, users/invite **10**, consent gate 7, standalone-forms 6, beneficiaries/new 5. The **beneficiary consent gate** itself is untranslated (`[TODO] BEFORE YOU CONTINUE`, `[TODO] I accept the terms`). `[E]` saw a subset (chrome only).
- **[P2] Runtime `IntlError: MISSING_MESSAGE`** `[N]` — `adminBugReports.severity.critical` missing for `es` on `/admin/bug-reports`; plus a server-side `MISSING_MESSAGE` on `/admin`.
- **[P2] `[TODO]` in global chrome (every page)** `[N+E]` — search/help/assistant: `[TODO] Search…`, `[TODO] Help & support`, `[TODO] Ask the assistant`, `[TODO] Open AI assistant` (also disabled).
- **[P2] Add-beneficiary form fully untranslated** `[N+E]` — modal title `[TODO] Add beneficiary`, labels English.
- **[P2] Beneficiaries table column headers English under `es`** `[N+E]`.
- **[P2] Mixed EN/ES dashboard** `[E]` — sidebar/widget titles English while chrome Spanish.
- **[P2] 404 / not-found page English-only under `es`** `[E]`.
- **[P2] PWA install prompt re-appears after "Ahora no" + overlaps content** `[E]`.
- **[P2] Catalogs slow first paint** `[E]🔬` — warm 2.3–5.9s, cold-compile ~49s while `/api/catalogs` returns 200/41 fast (dev-compile cost, not a hang; "perpetual spinner" REFUTED). Recommend `loading.tsx`. — `CatalogTree.tsx:200-203`
- **✅ No blank / infinite-spinner / error / dead-end screens on any of 47 routes** `[N]`; every route 200 with seeded data.

## 10. UI  `[N+E]`
- **[P2] Beneficiary create form: password field accessible-name collides with the "Show password" toggle** `[E]` — `getByLabel(/password/i)` matches the `<svg role="switch" aria-label="Show Password">` → a11y/labelling ambiguity. — `e2e/beneficiaries.spec.ts:38`
- **[P2] Admin alerts modal: redundant close button + ~50px empty header band** `[E]🔬` — `AppDialog` paints its own header/`×` over the modal's own `g-modal-head` → two `×`. — `AppDialog.tsx:111-113`. Evidence: `deep/admin-alerts-create-modal.png`
- **[P2] Beneficiaries search input role `textbox` not `searchbox`** `[E]` — desktop SearchBox is intentional `type="text"` (mobile is `type="search"`) → primarily test-debt in the existing spec. — `SearchBox.tsx:39`
- **[P2] Sidebar nav labels truncated** `[E]` — "Operacio-", "Herramie-", "Administ-" in the icon rail.
- **[P2] Mobile (390px) header crowding** `[E]` — Export/Add buttons overlap the page title.
- **✅ All 47 staff routes render (HTTP 200)**, no 4xx/5xx sub-requests, no `pageerror` `[N]`. **Modal z-index + typography correct** (known failure modes REFUTED) `[N+E]`.

---

## 11. Cross-cutting themes (only visible across both audits)
1. **Dependency-dedup failures** — `ioredis` ×2 (P0 #1) + `zod` ×3 (P0 #2). `pnpm.overrides` not deduping nested copies. One dedupe pass → two P0s.
2. **Cross-package zod `instanceof` boundary** — Forms submit-500 (P0 #4) + OpenAPI generator (P0 #2). Don't rely on `instanceof` across `@ga10/shared` ↔ `@ga10/web`; map errors structurally.
3. **`super_admin` vs `superadmin` string mismatch** — reports P1; **audit every role string-match** (the canonical admin may be mis-scoped elsewhere).
4. **Broad `es` i18n debt** — `[TODO]`/`[NEEDS REVIEW]` across whole modules incl. a destructive dialog and the consent gate. Materially hurts a Spanish deployment.
5. **Env/config drift** — Redis `:6379` vs `:6380` (test), broken `db:*` scripts, doctor Windows path, CSP http-vs-https avatar. A pass over dev-env config consistency.

## 12. Coverage gaps (neither audit covered — close these)
- **Portal** (`/portal/*`, `aud:portal`) — neither walked it live.
- **Modules with no deep pass:** DMS, inbox, insights, library, address-book, sync/offline, AI assistant. *(Forms shows how much hides under a 200-load.)*
- **Async/signed report generation + Docker worker queues** — not exercised end-to-end.
- **DB external-side** — no DBHub; DB correctness is native-only.
- **Cross-browser / visual-baseline / offline-PWA / full e2e matrix** — out of scope for both.
- **`pnpm doctor:json` / `knip:check`** — not run (Windows ESM crash / not installed).

## 13. Recommended fix order (by leverage)
1. **`pnpm` dedupe ioredis + zod** (align bullmq's nested ioredis to pinned 5.10.1; collapse zod to one version) → clears **P0 #1 and #2** together; unblocks `typecheck` + `build`.
2. **Cross-package zod error handling** (don't rely on `instanceof`) → clears **P0 #4** (Forms 500) and hardens #2.
3. **Forms P0 #5 + #6** — add server-side validation to the public submit; allowlist `/f` + `/api/forms/public` in middleware. *(Highest user-facing impact: the standalone-forms feature is currently broken + insecure.)*
4. **Reports `super_admin` scope fix** (`office-scope.ts:43`) + audit other role string-matches.
5. **`es` i18n sweep** — the `[TODO]`/`[NEEDS REVIEW]` modules + the `Delete form {name}` interpolation + the consent gate.
6. **Hygiene** — broken `db:*` scripts, Redis port mismatch in tests, CSP avatar scheme, lint a11y errors, the silent-filter-drop → 4xx/warning.

## 14. Verdict
**⛔ BLOCKED.** Six independent P0s (no overlap between audits): 2 dependency-dedup/build failures, 1 contract break, **3 Forms-module defects** (submit 500, unvalidated public submit, unreachable anonymous flow). Beyond the blockers, the app is **structurally stable** — all 47 staff routes load 200, no crashes/blank screens, and the reported combined-filter "screen error" does **not** reproduce — but a **broad `es` i18n problem** and several env/config + silent-degradation issues remain. The two audits are **complementary**: native owns Static/DB/broad-i18n/"does it load"; external owns runtime-contract + deep "does it actually work." Ship-gating needs **both**.
