# QA Audit Report — Gallium (`@ga10/web`) — Module: reports

- **Scope:** Per-module — **reports** (`/reports` → `/api/reports/**`, ~58 endpoints: templates/lifecycle, generate, datasources, PKI/verify/CRL/signature, download/public, subscriptions, broadcasting, marketplace, api-keys, **v1 Report-as-API**, wizard, AI) — higher-depth, 4 scoped lenses.
- **Branch / commit:** `feat/skill-qa` @ `858b8958`
- **App under test:** live dev server on http://localhost:3650; docker stack healthy; DB seed — 4 `report_template_v2`, 9 `generated_report`, 1 `report_subscription`, 1 `report_api_key`.
- **Method:** repo-wide deterministic gate (carried) → reports deep pass via 4 lens agents (templates/generate/datasources · public/Report-as-API · auth/anon/IDOR · AI/wizard/UX) driving the real HTTP API as admin/super_admin/editor/viewer/auditor + an anonymous jar, with DB read-back → **adversarial verify (completed this run)**.
- **Severity bands:** every finding shows the level↔band pair — **P0 · High**, **P1 · Medium**, **P2 · Low**.
- **Run cost:** 20 agents, ~1.20M agent tokens, ~47 min.

> **Line-number caveat:** line numbers below are as-of commit `858b8958` and may have drifted across later commits. The **function/symbol name is the primary anchor**; the line number is a hint — locate by symbol, not by line.

## Verdict: ⛔ BLOCKED — 1× P0 (repo-wide gate); the module carries the most severe P1s of any module

No module-level P0 (every issue fails-closed or needs an authenticated session), but **5 confirmed P1 (Medium)** — including the **most serious functional/security findings across all per-module runs**: an **IDOR that exfiltrates report PDFs**, **two SSRF vectors** in the datasource resolver (one reaching production scheduled generation), the **`super_admin`=0-rows** regression breaking the whole data layer, and the **Report-as-API** dead at the edge. The ship-blocker remains the repo-wide typecheck **P0 · High**. Adversarial verify **confirmed all 5 P1**.

| Layer | P0 · High | P1 · Medium | P2 · Low |
| --- | --- | --- | --- |
| DB | 0 | 0 | 2 |
| Functional | 0 | 5 | 5 |
| UX | 0 | 0 | 1 |
| UI | 0 | 0 | 1 |
| **Module total** | **0** | **5** | **9** |

**Totals — High: 0 · Medium: 5 · Low: 9** (module). Including the repo-wide gate: **High: 1 · Medium: 8 · Low: 10**.

> **Healthy (verified):** the signature/download/distribution **authorization model is largely solid** — `/download/[jobId]`, `/signature/[id]` + `/sign` are owner-or-admin gated (cross-user → 403, CSRF enforced); `/generated` + `/subscriptions` lists are owner-scoped; subscription PATCH/DELETE enforce ACL + per-row ownership; marketplace import is published-only + IDOR-guarded; `admin/*` + `api-keys` + `broadcasting` list + `pki/init` are role-gated (editor/viewer/auditor → 403); `generate` rejects anon (401) / missing CSRF (403) / unknown template (404) / bad params (400). The **AI/wizard routes are well-hardened on basics** (all 401 anon, every invalid body 400-not-500, per-user rate-limit 429, `prisma-preview` model+field allowlist, **direct** internal SSRF blocked). The **API-key auth itself is sound** (allowed slug → 200, disallowed → 403, bad/revoked → 401, fails-closed scoping → 0 rows). The `/verify/[hash]` **page** end-user QR flow is intact (self-verifies via direct DB read).

---

## Gate (Stage A) — repo-wide, carried from the same-commit runs

| Check | Result | Sev |
| --- | --- | --- |
| `pnpm typecheck` | **98 errors** — duplicate `ioredis`/bullmq `TS2345`; build blocked | **P0 · High** |
| `pnpm lint` | 8 errors / 1342 warnings / 256 infos | P1 · Medium / P2 · Low |
| `pnpm test` | 4 failed (`session-channel` BroadcastChannel/jsdom), 2425 passed | P1 · Medium |
| root `db:*` scripts | broken on pnpm 9.15 (missing `exec`) | P1 · Medium |
| `db-checks.mjs` | `prisma validate` ✓; 36 destructive-DDL warns; drift unverified | P2 · Low |
| doctor:json / knip | Windows ESM crash / not installed | Not run |

> The typecheck **P0 · High** is the duplicate `ioredis`/bullmq `TS2345` dedupe issue (shared: SHARED-001). See [shared-issues](../shared-issues.md#shared-001).

---

## 1. DB

- **[RPT-P2-001]** [P2 · Low] DB · Report-template audit trail never writes — `AUDITED_MODELS` keys on the DB table name `report_template_v2` but Prisma passes the model name `ReportTemplate`, so template create/publish/delete audit silently no-ops (`entity_audit_log` = 0 rows for it). (Prior #3 confirmed.) — `apps/web/src/server/prisma-audit.ts` **Acceptance test:** `creating/publishing/deleting a ReportTemplate writes ≥1 entity_audit_log row (AUDITED_MODELS keyed by the Prisma model name 'ReportTemplate')`
- **[RPT-P2-002]** [P2 · Low] DB · Seeded `report_api_key` is permanently unusable — the seed row's `prefix` is `rk_dev_` (7 chars), but `verifyApiKey` looks up `prefix = key.slice(0,10)` (`PREFIX_LENGTH=10`), so a 10-char slice can never equal the stored 7-char value → the advertised "1 working API key" can never authenticate. (Self-issued keys via `POST /api/reports/api-keys` are correct.) — `report-api-key.service.ts` **Acceptance test:** `verifyApiKey(seeded key) authenticates → 200 (stored prefix length === PREFIX_LENGTH)`

## 2. Functional

### P1 · Medium

### [RPT-P1-001] [P1 · Medium] Functional/Security · IDOR — `GET /api/reports/status/[jobId]` leaks the report hash (= the public-download token) → anonymous PDF exfiltration
- **What:** `getJobStatus(jobId)` queries by `jobId` only, with **no ownership/office scoping**, and returns the report **`hash`** — which is exactly the token consumed by the **unauthenticated** `GET /api/reports/download/public/[token]`. BullMQ `jobId`s are **sequential integers**. Live chain: admin generates a backend report → `jobId 52`; a **viewer** (non-owner) `GET /api/reports/status/52` → 200 with admin's `generatedReportId` + (when `done`) the **hash**; an **empty cookie jar** then `GET /api/reports/download/public/<hash>` → **200, `%PDF-`, real bytes**. The sibling `/api/reports/download/[jobId]` DOES enforce ownership — confirming the status route's omission is a genuine gap.
- **Repro:**
```bash
# log in as a NON-OWNER viewer, capture the cookie jar (admin already generated jobId 52)
curl.exe -c viewer.jar -X POST http://localhost:3650/api/auth/login \
  -H "Content-Type: application/json" \
  -d '{"email":"viewer@ga10.com","password":"<seed-pw>"}'
# read a FOREIGN job's status (no ownership scope, returns the hash)
curl.exe -b viewer.jar http://localhost:3650/api/reports/status/52
# expect: 403/404 (not owner), no hash -> actual: 200 with admin's generatedReportId + hash
# hand the harvested hash to an ANONYMOUS party (EMPTY cookie jar):
curl.exe http://localhost:3650/api/reports/download/public/<hash> -o out.pdf
# expect: 403/404 -> actual: 200, %PDF- real bytes (beneficiary PII)
```
- **Impact:** any authenticated low-priv/cross-office user can enumerate `/status/1..N`, harvest other tenants' report hashes, and hand them to an anonymous party who downloads the generated/signed PDFs (**beneficiary PII**) with only IP rate-limiting. Broken access control + sensitive-data exposure. (Not P0 only because exfil needs the report to reach `done`.)
- **Fix:** scope `getJobStatus` to the requester (owner-or-admin, like `/download/[jobId]`) and **do not return the hash** to non-owners; consider non-enumerable jobIds.
- **Verification:** CONFIRMED by both verifiers (full chain reproduced live; anonymous %PDF- download).
- **Where:** `apps/web/src/server/services/report-generate.service.ts:309-330` + `apps/web/src/app/api/reports/status/[jobId]/route.ts`
- **Acceptance test:** `GET /api/reports/status/<foreignJobId> as non-owner viewer -> 403/404 AND the response body never contains 'hash'`

### [RPT-P1-002] [P1 · Medium] Functional/Security · SSRF — DNS hostname resolving to an internal IP bypasses `validateDatasourceUrl` (affects production datasource resolution)
- **What:** `validateDatasourceUrl` only string-matches the parsed **hostname** against literal IP/localhost patterns — it **never resolves DNS** (the module comment admits DNS-rebinding is unclosed). Live as **viewer**: `POST /api/reports/wizard/rest-fetch {"url":"http://127.0.0.1.nip.io:3650/api/version"}` → **200 `{"version":"0.1.0"}`** (the internal Next API body). Direct `127.0.0.1` / `169.254.169.254` / `localhost` are correctly **403**; only the wildcard-DNS name slips through. `169.254.169.254.nip.io/latest/meta-data/` was **attempted** (500 connect-error, not 403) — on a cloud host it would reach the **IAM credential endpoint**.
- **Repro:**
```bash
# log in as viewer, capture jar + CSRF
curl.exe -c viewer.jar -X POST http://localhost:3650/api/auth/login \
  -H "Content-Type: application/json" -d '{"email":"viewer@ga10.com","password":"<seed-pw>"}'
CSRF=$(curl.exe -b viewer.jar -s http://localhost:3650/api/auth/csrf | jq -r .token)
# wildcard-DNS hostname that resolves to loopback — bypasses the string-match validator
curl.exe -b viewer.jar -X POST http://localhost:3650/api/reports/wizard/rest-fetch \
  -H "x-csrf-token: $CSRF" -H "Content-Type: application/json" \
  -d '{"url":"http://127.0.0.1.nip.io:3650/api/version"}'
# expect: 403 (blocked internal) -> actual: 200 {"version":"0.1.0"} (internal Next body)
# control — direct loopback IS blocked:
curl.exe -b viewer.jar -X POST http://localhost:3650/api/reports/wizard/rest-fetch \
  -H "x-csrf-token: $CSRF" -H "Content-Type: application/json" \
  -d '{"url":"http://127.0.0.1:3650/api/version"}'
# expect+actual: 403
```
- **Impact:** the **same validator gates the production `resolveDatasource`** (rest-api/graphql `safeFetch`), so a **saved report template's REST/GraphQL datasource can read internal services / cloud metadata during scheduled generation & broadcast** — not just the wizard. Authenticated (any staff role incl. viewer).
- **Fix:** resolve the host to its IP(s) and block private/link-local ranges **after** resolution (and re-check on every redirect — see below); reject multi-A-record/rebinding.
- **Verification:** CONFIRMED by both verifiers (internal body exfiltrated as viewer; controls 403).
- **Where:** `apps/web/src/server/reports/datasource-resolver.ts:91-104`
- **Acceptance test:** `POST /api/reports/wizard/rest-fetch {url:'http://127.0.0.1.nip.io:3650/api/version'} -> 403 (host resolved + private/link-local range blocked post-resolution)`

### [RPT-P1-003] [P1 · Medium] Functional/Security · SSRF — `wizard/rest-fetch` follows redirects to internal hosts (raw `fetch`, not `safeFetch`)
- **What:** `rest-fetch` validates only the **initial** URL then calls raw `fetch()` with default `redirect:'follow'`. Live as viewer: `POST …/wizard/rest-fetch {"url":"https://httpbin.org/redirect-to?url=http://127.0.0.1:3650/api/version&status_code=302"}` → **200 `{"version":"0.1.0"}`** — the public host's 302 to loopback was followed and the internal body returned. (The production resolver uses `safeFetch` with `redirect:'manual'` + per-`Location` re-validation; `rest-fetch` was never given that hardening.)
- **Repro:**
```bash
# viewer jar + CSRF as above
curl.exe -b viewer.jar -X POST http://localhost:3650/api/reports/wizard/rest-fetch \
  -H "x-csrf-token: $CSRF" -H "Content-Type: application/json" \
  -d '{"url":"https://httpbin.org/redirect-to?url=http://127.0.0.1:3650/api/version&status_code=302"}'
# expect: 403 (redirect Location re-validated) -> actual: 200 {"version":"0.1.0"} (followed 302 to loopback)
```
- **Fix:** route `rest-fetch` through `safeFetch`.
- **Verification:** CONFIRMED by both verifiers (redirect-to-loopback body leaked; direct loopback 403).
- **Where:** `apps/web/src/app/api/reports/wizard/rest-fetch/route.ts:92`
- **Acceptance test:** `POST /api/reports/wizard/rest-fetch with a public URL that 302-redirects to http://127.0.0.1:3650 -> 403 (each redirect Location re-validated via safeFetch)`

### [RPT-P1-004] [P1 · Medium] Functional · `super_admin` gets 0 rows everywhere — office-scope admin-bypass matches `superadmin` but the seeded role is `super_admin` (shared: SHARED-003)
- **What:** `POST /api/reports/datasources/preview {type:internal, queryKey:beneficiary-list}` → **25 rows as `admin@ga10.com`** but **0 rows (`{"rows":[]}`) as `superadmin@ga10.com`**. Same for `wizard/query-preview`. The highest-privilege role silently sees **no** report data.
- **Repro:**
```bash
# admin baseline
curl.exe -c admin.jar -X POST http://localhost:3650/api/auth/login \
  -H "Content-Type: application/json" -d '{"email":"admin@ga10.com","password":"<seed-pw>"}'
CSRF=$(curl.exe -b admin.jar -s http://localhost:3650/api/auth/csrf | jq -r .token)
curl.exe -b admin.jar -X POST http://localhost:3650/api/reports/datasources/preview \
  -H "x-csrf-token: $CSRF" -H "Content-Type: application/json" \
  -d '{"type":"internal","queryKey":"beneficiary-list"}'
# expect+actual: 25 rows
# top role
curl.exe -c sa.jar -X POST http://localhost:3650/api/auth/login \
  -H "Content-Type: application/json" -d '{"email":"superadmin@ga10.com","password":"<seed-pw>"}'
CSRF=$(curl.exe -b sa.jar -s http://localhost:3650/api/auth/csrf | jq -r .token)
curl.exe -b sa.jar -X POST http://localhost:3650/api/reports/datasources/preview \
  -H "x-csrf-token: $CSRF" -H "Content-Type: application/json" \
  -d '{"type":"internal","queryKey":"beneficiary-list"}'
# expect: 25 rows (top role) -> actual: {"rows":[]} (0 rows, fails closed)
# confirm the seeded role name vs the office-scope literal:
docker exec ga10-postgres psql -U ga10 -d ga10 -c "SELECT name FROM role WHERE name LIKE 'super%';"
# expect: matches the 'superadmin' literal -> actual: 'super_admin' (underscore mismatch)
```
- **Root cause:** `office-scope.ts:43` `isAdminUser()` filters `role.name IN ('admin','superadmin')`, but the seeded role is **`super_admin`** (underscore — `ROLES.SUPER_ADMIN`), so it fails the bypass, is office-scoped to HQ (which holds 0 of the 25 beneficiaries), and fails closed to 0 rows. `resolveReportOfficeScope` backs **preview, generate, subscription, broadcast** → the whole reports data layer.
- **Impact:** core data layer broken for the top role across the module (under-permissioning; fails closed → no data leak, hence P1 not P0). (Same `superadmin` literal also appears in `apps/worker/mcp-runtime.ts`, bug-report jobs, broadcasting routes — audit all.)
- **Fix:** use the `ROLES.SUPER_ADMIN` constant / `'super_admin'` in `office-scope.ts:43` (and the other `superadmin` literals).
- **Verification:** CONFIRMED by all verifiers (admin 25 vs super_admin 0; super_admin requesting NORTH → `office_access_denied`, proving it's treated as office-scoped).
- **Where:** `apps/web/src/server/reports/office-scope.ts:43`
- **Shared:** the `['admin','superadmin']` vs seeded `super_admin` role-name mismatch — this is the canonical case (office-scope.ts). See [shared-issues](../shared-issues.md#shared-003).
- **Acceptance test:** `POST /api/reports/datasources/preview {type:internal,queryKey:beneficiary-list} as super_admin -> rows.length === 25 (same as admin; isAdminUser matches 'super_admin')`

### [RPT-P1-005] [P1 · Medium] Functional · The entire Report-as-API (`/api/reports/v1/*`) is unreachable for its cookieless API-key clients (shared: SHARED-004)
- **What:** `middleware.ts` `PUBLIC_PATHS` whitelists `/api/reports/generate/public`, `/api/reports/download/public`, `/api/reports/internal` but **omits `/api/reports/v1`**, so the edge returns `apiUnauthorized()` for any cookieless request **before the `x-api-key` handler runs**. Live (empty jar, `x-api-key` header): `GET /api/reports/v1/<slug>` + `/meta` → **401 edge shape**; with a staff cookie (bypassing the edge) the handler returns proper `missing_api_key`/`invalid_api_key`/`slug_not_allowed` — proving the full external-key auth is **dead code in production** for its intended audience.
- **Repro:**
```bash
# intended external client: EMPTY cookie jar + x-api-key header (no staff session)
curl.exe -i -H "x-api-key: rk_live_<key>" http://localhost:3650/api/reports/v1/<slug>
curl.exe -i -H "x-api-key: rk_live_<key>" http://localhost:3650/api/reports/v1/<slug>/meta
# expect: handler codes (missing_api_key/invalid_api_key/slug_not_allowed) -> actual: 401 edge apiUnauthorized shape (handler never runs)
```
- **Impact:** the documented external "Report as API" feature (rpt-4-data) is entirely non-functional for external API-key consumers. Fails closed (no exposure).
- **Fix:** add `/api/reports/v1` (and `/api/reports/verify`, `/api/reports/pki/crl`) to `PUBLIC_PATHS`; the per-key auth/scope already works once reached.
- **Verification:** CONFIRMED by both verifiers (edge `unauthorized` vs handler `missing_api_key` codes).
- **Where:** `apps/web/src/middleware.ts:81-123`
- **Shared:** same `PUBLIC_PATHS`-omission class that breaks `/api/reports/verify` + `/api/reports/pki/crl`. See [shared-issues](../shared-issues.md#shared-004).
- **Acceptance test:** `GET /api/reports/v1/<slug> with an EMPTY cookie jar + valid x-api-key -> reaches the handler (code in {200, missing_api_key, invalid_api_key, slug_not_allowed}, never the edge 401 apiUnauthorized shape)`

### P2 · Low (Functional)

- **[RPT-P2-003]** [P2 · Low] `broadcasting/[id]/progress` (SSE) missing the role/owner check — gated only with bare `requireAuth`, so editor/viewer/auditor get **200** streaming a broadcast's `sent/failed/total` counts while `GET /broadcasting/[id]` correctly 403s them. — `apps/web/src/app/api/reports/broadcasting/[id]/progress/route.ts:14-22` **Acceptance test:** `GET /api/reports/broadcasting/<id>/progress as a non-owner editor/viewer/auditor -> 403`
- **[RPT-P2-004]** [P2 · Low] `GET /api/reports/templates/[id]` discloses any template's config to any authenticated user — no ownership/published check; a viewer reads a foreign template's `datasources`/`queryKey`/`parameters`/`sampleData`. Lower impact (`sampleData` is static example rows, not live PII) but leaks another tenant's report internals/query wiring. — `apps/web/src/app/api/reports/templates/[id]/route.ts:10-14` **Acceptance test:** `GET /api/reports/templates/<foreignId> as a non-owner viewer -> 403 (no datasources/queryKey/parameters disclosed)`
- **[RPT-P2-005]** [P2 · Low] Beneficiary PII sent to the LLM as prompt input — wizard `ai-suggest-columns`/`ai-calc-expression`/`ai-generate-layout` embed up to 20–30 raw beneficiary `sampleData` rows (name/email/birthDate) into the model `user` message, violating the project rule "PII to metadata only — never input/output" (only the `cachedComplete` log carries userId/officeId; the **prompt body** carries the PII). — `apps/web/src/server/ai/prompts/wizard-column-suggest.ts` **Acceptance test:** `the wizard ai-suggest-columns prompt body contains no raw beneficiary sampleData PII (name/email/birthDate) — PII passed via metadata only`
- **[RPT-P2-006]** [P2 · Low] `/api/reports/verify/[hash]` + `/api/reports/pki/crl` 401 anonymously (shared: SHARED-004) — both handlers are documented public but omitted from `PUBLIC_PATHS`; programmatic/3rd-party hash-verify + CRL fetch are broken (the QR-scan **page** flow is intact). (Prior #2 confirmed.) See [shared-issues](../shared-issues.md#shared-004). — `apps/web/src/middleware.ts` **Acceptance test:** `GET /api/reports/verify/<hash> and GET /api/reports/pki/crl with an EMPTY cookie jar -> 200 (not edge 401)`
- **[RPT-P2-007]** [P2 · Low] `POST /api/reports/templates` returns 500 on malformed JSON — no try/catch around `req.json()` (generate + datasources/preview wrap it → 400). (Prior #4 confirmed.) — `apps/web/src/app/api/reports/templates/route.ts:18-22` **Acceptance test:** `POST /api/reports/templates with a malformed JSON body -> 400 (not 500)`

## 3. UX

- **[RPT-P2-008]** [P2 · Low] UX · "Report Designer" rail nav link is a 404 dead-end — `nav-config.ts:79` links `/reports-builder` but that route has only an `AGENTS.md`, no `page.tsx` → live `GET /reports-builder` → 404 (the real designer lives at `/reports/designer/[id]`, no index). — `apps/web/src/app/(dashboard)/reports-builder` **Acceptance test:** `GET /reports-builder -> 200 (the nav link target resolves, not 404)`

## 4. UI

- **[RPT-P2-009]** [P2 · Low] UI/i18n · English nav label + `[TODO]` strings on reports pages (shared: SHARED-007) — `navigation.items.reportDesigner = "Report Designer"` (raw English in the ES rail); `reports.signature.*` has **13 `[TODO]`** strings (Clear, Sign report, Draw, Type, Signing…, Download signed report…) visible when signing a report; an orphan `reportDesigner` namespace holds 311 unused `[TODO]`. The `/reports` hub body itself renders clean ES (no chart/CSP console errors). See [shared-issues](../shared-issues.md#shared-007). — `apps/web/messages/es.json` **Acceptance test:** `messages/es.json reports.signature.* and navigation.items.reportDesigner contain no '[TODO]' marker and no raw English on the ES UI`

---

## Bugs the individual tests MISSED — the headline value

Many `reports*.spec.ts` + route tests exist, yet every finding is `missedByTests`:

- **Status-IDOR (P1)** — specs hit `/status` as the **owner**; none read a **foreign** jobId as a low-priv role and chain to the anonymous public download.
- **Both SSRFs (P1)** — no spec points `rest-fetch`/the datasource resolver at a **DNS-rebinding host or a redirect** to loopback; direct-IP blocking is tested, the bypass isn't.
- **`super_admin`=0 rows (P1)** — specs run as `admin`; none assert the **`super_admin`** row count (the underscore mismatch is invisible without the cross-role diff).
- **Report-as-API unreachable (P1)** — no spec hits `/v1` with an **empty cookie jar + API key** (the intended external client); cookie-carrying specs reach the handler and pass.
- **broadcasting-progress / template-config / PII-to-LLM (P2)** — only surface under a **non-owner role** / a **PII-source datasource** the happy-path specs never set up.

## What was NOT tested before — now exercised

- The **full IDOR chain** status → hash → anonymous public download (with real %PDF- bytes).
- **SSRF** via DNS-rebinding and redirect against `rest-fetch` **and** the shared production resolver.
- The **Report-as-API** external surface with a real/empty/revoked API key + empty cookie jar.
- **Per-role** access across signature/download/distribution/PKI-admin, and the **`super_admin`** data-layer regression across preview/wizard/generate.
- **AI/wizard** auth/CSRF/rate-limit/PII-to-model + the `prisma-preview` allowlists.

## Cross-cutting themes

- **`super_admin` string-match** (`['admin','superadmin']` vs the seeded `super_admin`) — first seen in the total run, now proven to **silently break the entire reports data layer** for the top role. Audit every `superadmin` literal repo-wide.
- **`PUBLIC_PATHS` omissions** keep breaking documented-public/external surfaces (`/api/reports/v1`, `/verify`, `/pki/crl` here; `/f`, `/api/forms/public` in form-engine). A single review of intended-public routes vs `PUBLIC_PATHS` would close all of them.
- **The datasource resolver is an SSRF hotspot** — DNS-rebinding (unclosed by the validator's own admission) **and** unguarded redirects, and it's shared by **production scheduled generation**, so a saved template is a persistent exfil vector. Highest-priority security fix.
- **Capability-token leakage** (the report `hash`) — exposing it to non-owners via `/status` defeats the "anyone-with-the-hash" public-download model. Don't return capability tokens to non-owners.
- **PII to the LLM** — the wizard sends real beneficiary rows to the model input, a privacy/compliance gap (rated P2 but worth treating as a privacy P1 if the data is live).

## Modules covered / NOT covered

- **Deep-audited:** reports — templates/lifecycle/generate/datasources, public + Report-as-API + api-keys, signature/download/distribution IDOR, PKI-admin, AI/wizard (incl. SSRF), and the rendered ES hub/sign panel.
- **Not in scope this run:** every other module (per-module audit). The repo-wide gate P0 still applies. (The async/signed backend generation + Docker worker queue weren't exercised end-to-end — the worker was down, so jobs stayed `waiting`.)

## Not run / skipped

- `pnpm doctor:json` (Windows ESM crash), `pnpm knip:check` (not installed), DB drift — carried from the gate.
- End-to-end **backend (Puppeteer) generation** to `done` (the Docker worker was down; the IDOR chain was completed by bridging a `done` row with a real seed hash — the access-control gap itself is independent of the worker).

## Recommended fix order

1. **SSRF (both, P1)** — resolve-then-block private IPs in `validateDatasourceUrl` **and** route `rest-fetch` through `safeFetch` (redirect re-validation). This protects **production scheduled generation**, so it's first.
2. **Status-IDOR (P1)** — owner-or-admin scope `getJobStatus` and stop returning the `hash` to non-owners.
3. **`super_admin` role-match (P1)** — fix `office-scope.ts:43` (+ the other `superadmin` literals) — restores the whole data layer for the top role.
4. **`PUBLIC_PATHS` (P1 + P2)** — add `/api/reports/v1`, `/api/reports/verify`, `/api/reports/pki/crl` (unblocks Report-as-API + public verify/CRL together).
5. **P2 batch** — broadcasting-progress role check, template-config scope, PII-out-of-LLM-prompt, templates 500→400, audit-trail model name, api-key prefix length, designer 404, sign-panel i18n.
6. Repo-wide gate (ioredis dedupe → typecheck P0).
