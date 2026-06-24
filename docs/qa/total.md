# QA Audit Report — Gallium (`@ga10/web`) — TOTAL (all modules)

- **Scope:** Total audit (all modules auto-discovered; deep pass capped to the 6 highest-risk modules by the gate's build P0)
- **Branch / commit:** `feat/skill-qa` @ `4dd063e8` (working tree adds the `qa-audit` skill)
- **App under test:** live dev server on http://localhost:3650; docker `ga10-postgres`/`redis`/`minio` healthy; DB seeded — 16 users, 25 beneficiaries (NORTH 13 / SOUTH 12 / HQ 0), 15 offices, 104 alerts; roles include both `admin` and `super_admin`.
- **Method:** deterministic gate (typecheck/lint/tests/DB/static) → cheap module discovery → interaction-driven deep pass (6 parallel module agents driving the real HTTP API with cookie jars + CSRF, valid+invalid payloads, anonymous + role-scoped flows, CRUD round-trips with DB read-back) → 14 adversarial verifiers (each re-ran the repro to refute) → consolidation.
- **Run cost:** 20 agents, ~1.25M agent tokens, ~52 min wall-clock for the deep pass.

> **Line-number caveat:** line numbers below are as-of commit `4dd063e8` and may have drifted across later commits. The **function/symbol name is the primary anchor**; the line number is a hint — locate by symbol, not by line.

## Verdict: ⛔ BLOCKED — 2× P0

The build does not typecheck (P0) and the anonymous public-form flow is unreachable (P0). Beyond those, the interaction-driven pass found **6 P1** and **16 P2** — almost all invisible to the existing unit/e2e suites. Adversarial verify **corrected 3 of the probe agents' own severities** (1 P0→P1, 2 P1→P2) and **confirmed the portal `session_expired` prior-P0 is now FIXED**.

| Layer | P0 · High | P1 · Medium | P2 · Low |
| --- | --- | --- | --- |
| DB | 0 | 0 | 3 |
| Functional | 2 | 6 | 10 |
| UX | 0 | 0 | 2 |
| UI | 0 | 0 | 1 |
| **Total** | **2** | **6** | **16** |

**Totals — High: 2 · Medium: 6 · Low: 16** (deep pass). Incl. the repo-wide gate P1s: **High: 2 · Medium: 9 · Low: 18**.

> **Gate-level findings** (typecheck, lint, unit tests, db scripts) are additionally counted in the gate table below; the Functional P1 count above is the **deep-pass** functional defects. Including the 3 gate P1s (lint errors, 4 failing unit tests, broken `db:*` scripts) the run total is **2× P0 / 9× P1 / 18× P2**.

---

## Gate (Stage A) — deterministic, ~0 agent tokens

| Check | Result | Sev |
| --- | --- | --- |
| **[TOT-P0-001]** `pnpm typecheck` | **98 errors** across services/routes/queues | **P0 · High** |
| **[TOT-P1-001]** `pnpm lint` | **8 errors**, 1342 warnings, 256 infos | P1 · Medium / P2 · Low |
| **[TOT-P1-002]** `pnpm test` (unit) | **4 failed**, 2425 passed, 3 skipped | P1 · Medium |
| `node scripts/qa-audit/db-checks.mjs` | `prisma validate` ✓, 0 errors; 36 destructive-DDL warns; drift unverified (tooling) | P2 · Low |
| **[TOT-P1-003]** root `db:*` scripts | **broken on pnpm 9.15** (missing `exec`) | P1 · Medium |
| `pnpm doctor:json` | crashes on Windows (`ERR_UNSUPPORTED_ESM_URL_SCHEME`) | Not run |
| `pnpm knip:check` | `knip` binary not installed | Not run |
| `pnpm format:check` | exit 2 — 13 files | P2 · Low |

**Gate P0 detail — `pnpm typecheck` (98 errors)** (shared: SHARED-001)**:** every error is `TS2345: Argument of type 'string' is not assignable to parameter of type 'ExtractNameType<DataTypeOrJob, DefaultNameType>'` on BullMQ `connection: Redis` assignments. Root cause: a **duplicate `ioredis`** install (`apps/web/node_modules/ioredis` vs `apps/web/node_modules/bullmq/node_modules/ioredis`) — the root `pnpm.overrides` ioredis pin does not dedupe bullmq's nested copy, so the two `Redis` classes have distinct identities. Hits every `src/server/queues/*.queue.ts`, route handlers, services, schedulers. `tsc --noEmit` exits 2 → `prebuild`/`next build` cannot pass. Example sites: `src/server/services/report-generate.service.ts:277`, `src/server/services/portal-auth.service.ts:93`, `src/server/services/library.service.ts:438`.

See [shared-issues](shared-issues.md#shared-001).

**Repro:**
```bash
pnpm typecheck
# expect: 0 errors  →  actual: 98× TS2345 on BullMQ `connection: Redis` (duplicate ioredis: apps/web/node_modules/ioredis vs bullmq/node_modules/ioredis)
```

**Repro (gate P1s):**
```bash
pnpm lint           # [TOT-P1-001] expect: 0 errors  →  actual: 8 errors (+1342 warnings, 256 infos)
pnpm test           # [TOT-P1-002] expect: all pass   →  actual: 4 failed / 2425 passed / 3 skipped
pnpm db:generate    # [TOT-P1-003] expect: runs        →  actual: broken on pnpm 9.15 (missing `exec`)
```

---

## 1. DB

**Healthy core:** `prisma validate` passes, the seeded DB has every relation, all foreign keys resolve. Three non-blocking defects:

### [TOT-P2-001] [P2 · Low] DB · Report-template audit trail never writes
- **What:** Create a report template via `POST /api/reports/templates`, then delete it → `entity_audit_log` has **0 rows** for that template, while other models log normally (beneficiary=20, dms=10, user=3).
- **Root cause:** `AUDITED_MODELS` (and `HEAVY_FIELDS_BY_MODEL`) key on the **DB table name** `report_template_v2` (the `@@map`), but Prisma's `$allOperations` passes the **Prisma model name** `ReportTemplate`. `AUDITED_MODELS.has('ReportTemplate')` is therefore `false` and the documented F2 template create/edit/publish/delete audit silently no-ops. Other audited models happen to match because they are not PascalCase-mapped.
- **Impact:** The compliance audit trail for the entire report-template lifecycle is silently absent — believed implemented, actually dead.
- **Fix:** Key `AUDITED_MODELS`/`HEAVY_FIELDS_BY_MODEL` on the Prisma model name (`ReportTemplate`), or normalize the model arg through the Prisma DMMF before the `.has()` check.
- **Where:** `apps/web/src/server/prisma-audit.ts:28`
- **Acceptance test:** `creating then deleting a ReportTemplate writes entity_audit_log rows for model ReportTemplate (AUDITED_MODELS keyed on the Prisma model name, not the @@map table name)`

### [TOT-P2-002] [P2 · Low] DB · A catalog can be set as its own structural parent (self-cycle)
- **What:** `PUT /api/catalogs/<id>` with `parentCatalogId == <id>` → 200, persisted with `parentCatalogId` equal to its own id.
- **Root cause:** The dependency-DAG layer guards self-edges (`syncStructuralDependency` requires `newParentId !== childId`; `addDependencyService` throws `self_dependency`/`catalog_cycle_detected`), but the structural `catalog.parentCatalogId` column is written directly by `updateCatalog` with no self-parent check.
- **Impact:** The tree column can hold a cycle the cascade/tree builders assume impossible → potential infinite loop / orphaned subtree in tree rendering.
- **Fix:** Reject `parentCatalogId === id` in `updateCatalogService` before the column write.
- **Where:** `apps/web/src/server/services/catalog.service.ts:246-249` + `catalog.repository.ts:152`
- **Acceptance test:** `PUT /api/catalogs/<id> with parentCatalogId == <id> returns 4xx (self_dependency) and does NOT persist a self-parent`

### [TOT-P2-003] [P2 · Low] DB · 36 data-losing DDL statements in migrations
- All intentional historical refactors (legacy reports drop, form-engine redesign, office/consent/glossary refactors, office-AI-budget removal). Surfaced for review per policy; not a defect.

---

## 2. Functional

### P0 · High

### [TOT-P0-002] [P0 · High] Functional · Anonymous public-form flow is unreachable (shared: SHARED-004)
- **What:** The single-use-link standalone-form flow — the entire point of the feature — is dead for anonymous recipients. With an **empty cookie jar**: `GET /api/forms/public/<token>` → **401 `{"error":{"code":"unauthorized"}}`**, `POST` same → **401** (token never consumed), `GET /f/<token>` → **307 → /login?next=…**.

**Repro:**
```bash
# empty cookie jar — no login at all
curl.exe -s -o NUL -w "%{http_code}`n" http://localhost:3650/api/forms/public/<token>
curl.exe -s -o NUL -w "%{http_code}`n" http://localhost:3650/f/<token>
# expect: 200 + form schema / 200 page  →  actual: 401 {"error":{"code":"unauthorized"}} and 307→/login (edge gate; /f + /api/forms/public not in PUBLIC_PATHS)
```

- **Root cause:** `/f/[token]` and `/api/forms/public/[token]` are **not in middleware `PUBLIC_PATHS`** (which lists `/library/ql`, `/verify`, `/public-reports`, `/api/reports/...` but neither `/f` nor `/api/forms/public`). `isPublic()` returns `false`, so the staff edge-gate 401s the API / 307s the page before the request ever reaches the handler. The 401 body is the exact shape of `apiUnauthorized()` (middleware), not the handler's `invalid_token`.
- **Proof / control:** The identical `GET` carrying an admin cookie returns **200 + the full form schema**, proving the handler is functional and the edge gate is the only blocker. Token is not consumed on the blocked request.
- **Impact:** 100% of anonymous form submissions fail. The route handler's own comment declares "No auth required; the single-use access token is the credential" — the contract is broken.
- **Fix:** Add `/f` and `/api/forms/public` to `PUBLIC_PATHS` (and keep the token as the credential in the handler).
- **Verification:** CONFIRMED by both adversarial verifiers (reproduced with distinct tokens + admin-cookie control test).
- **Where:** `apps/web/src/middleware.ts:81-123`
- **Acceptance test:** `anonymous GET /api/forms/public/<validToken> returns 200 with the form schema and GET /f/<token> returns 200 (not 307→/login), with no auth cookie`

See [shared-issues](shared-issues.md#shared-004).

### P1 · Medium

### [TOT-P1-004] [P1 · Medium] Functional/Security · Public token-submit persists schema-invalid + unknown fields with NO server-side validation
- **What:** `POST /api/forms/public/<token>` with `{"values":{"full_name":99999,"evil_unknown_field":"injected","phone":{"not":"a string"}}}` (required `email` missing, `full_name` wrong type, unknown key) → **200 `{responseId}`**; the garbage round-trips **verbatim** into `form_response.values` with `user_id NULL`.

**Repro:**
```bash
# authenticated cookie + token URL (the anonymous path is blocked by TOT-P0-002)
curl.exe -s -b jar.txt -H "x-csrf-token: $csrf" -H "Content-Type: application/json" `
  -d '{"values":{"full_name":99999,"evil_unknown_field":"injected","phone":{"not":"a string"}}}' `
  http://localhost:3650/api/forms/public/<token>
# expect: 400 field errors (email required, full_name type, unknown key)  →  actual: 200 {responseId}; garbage persisted verbatim, user_id NULL
```

- **Root cause:** `submitStandaloneSchema` is `z.object({ values: z.record(z.string(), z.unknown()) }).strict()` — `values` accepts arbitrary keys/values — and `submitStandalone()` writes `input.values` straight to the DB **without calling `buildResponseSchema`** against the bound `form_definition.fields` (the authed `/api/form-engine/submit` path does call it).
- **Severity note (corrected P0→P1 by verify):** Today reachable **only with an authenticated cookie + a token URL**, because the anonymous path is blocked by the P0 above. No SQL injection (Prisma JSONB is parameterized), no auth/privilege bypass, no data loss. ⚠️ **It becomes an anonymous validation bypass (true P0) the instant the middleware P0 is fixed** — fix both together, and add the server-side `buildResponseSchema` re-check before the fix lands.
- **Impact:** Violates the project's strict-unknown-rejection + server-side re-validation rules; garbage is persisted and forwarded to the alert worker.
- **Fix:** In `submitStandalone()`, build `buildResponseSchema(fields).strict()` from the bound form definition and `parse()` `values` before persisting (mirror the form-engine path).
- **Verification:** CONFIRMED (both verifiers reproduced the 200 + DB read-back; both flagged the auth caveat).
- **Where:** `apps/web/src/server/services/standalone-forms.service.ts:418-426`; schema `apps/web/src/server/http/schemas/standalone-forms.ts:68-73`
- **Acceptance test:** `POST /api/forms/public/<token> with a missing-required / wrong-type / unknown-key body returns 400 and writes NO form_response row`

### [TOT-P1-005] [P1 · Medium] Functional · `/api/form-engine/submit` returns 500 (not 400) on any schema-invalid payload (shared: SHARED-002)
- **What:** Valid payload → 200; any schema-invalid payload (wrong type, unknown field) → **500 `{"error":{"code":"internal"}}`** with no field errors. Every bad submit logs an internal error.

**Repro:**
```bash
curl.exe -s -o NUL -w "%{http_code}`n" -b jar.txt -H "x-csrf-token: $csrf" -H "Content-Type: application/json" `
  -d '{"formId":"<id>","values":{"unknown":1}}' http://localhost:3650/api/form-engine/submit
# expect: 400 with field-level errors  →  actual: 500 {"error":{"code":"internal"}} (instanceof ZodError false across @ga10/shared bundle)
```

- **Root cause:** `submit.service.ts` catches the `buildResponseSchema` parse failure with `if (e instanceof z.ZodError)`, but `buildResponseSchema` comes from `@ga10/shared`, which Next bundles as a **separate `zod` module instance** (shared is consumed as source; its `import { z } from 'zod'` resolves to a different class identity than the app's `zod`). `instanceof` is `false`, so the `ZodError` re-throws → generic 500. The route-level zod (the app's own copy) maps correctly (top-level unknown key → 400 `formErrors`; missing `formId` → 400 `fieldErrors`).
- **Impact:** Clients get no field-level validation; the renderer's `externalErrors` highlighting is dead; error monitoring fills with false `internal` errors. **Same defect class as the portal P1 below** — a single structural fix covers both.
- **Fix:** Don't rely on `instanceof` across the package boundary — detect structurally (`err?.name === 'ZodError'` / `typeof err.flatten === 'function'`), or have `buildResponseSchema` return a `safeParse` result, or dedupe `zod` to a single instance in the monorepo.
- **Verification:** CONFIRMED (both verifiers; one noted a curl-quoting red herring then reproduced from a file).
- **Where:** `apps/web/src/server/services/form-engine/submit.service.ts:99-104`
- **Acceptance test:** `POST /api/form-engine/submit with a schema-invalid body returns 400 with field-level errors, never 500`

See [shared-issues](shared-issues.md#shared-002).

### [TOT-P1-006] [P1 · Medium] Functional · `super_admin` sees 0 rows in reports — office-scope role-name mismatch (shared: SHARED-003)
- **What:** `POST /api/reports/datasources/preview {"type":"internal","queryKey":"beneficiary-list","params":{}}` → **admin@ga10.com = 25 rows, superadmin@ga10.com = 0 rows** (`{"rows":[]}`).

**Repro:**
```bash
# as superadmin@ga10.com (cookie jar super.txt)
curl.exe -s -b super.txt -H "x-csrf-token: $csrf" -H "Content-Type: application/json" `
  -d '{"type":"internal","queryKey":"beneficiary-list","params":{}}' `
  http://localhost:3650/api/reports/datasources/preview
# expect: 25 rows (same as admin)  →  actual: {"rows":[]} (role.name 'super_admin' != ['admin','superadmin'])
```

- **Root cause:** `isAdminUser()` filters `role.name in ['admin','superadmin']`, but the seeded role is **`super_admin`** (underscore — `seed-users-roles.ts:49`). The super-admin mapping never matches → `isAdmin=false` → the user is office-scoped to HQ, which holds 0 beneficiaries (all 25 are in NORTH/SOUTH). Flows through `resolveReportOfficeScope` into **every** reports data path (preview, generate, subscriptions, broadcasts).
- **Impact:** The platform's wildcard super-admin silently sees no beneficiary data in any report; `generate` still returns 200 + a valid-but-empty PDF. Borderline P0 (downgraded because data is correct for the real `admin` role and RLS is intact).
- **Fix:** Match `super_admin` (canonical seeded name) in `isAdminUser()`, or centralize the admin-role check on a single constant shared with the seed. Audit every other string-match of role names.
- **Verification:** CONFIRMED (both verifiers; JWT decoded `roles:["super_admin"]`).
- **Where:** `apps/web/src/server/reports/office-scope.ts:43`
- **Acceptance test:** `reports datasource preview returns the same row count for super_admin as for admin (isAdminUser matches the seeded 'super_admin' role name)`

See [shared-issues](shared-issues.md#shared-003).

### [TOT-P1-007] [P1 · Medium] Functional · User role/office assignment always 400 — schema validates IDs as `uuid()`, real IDs are non-uuid varchar
- **What:** `GET /api/admin/roles` returns ids like `seed-role-editor`, `seed-role-super_admin`. `POST /api/admin/users/<id>/roles {"roleId":"seed-role-editor"}` → **400 `{"fieldErrors":{"roleId":["Invalid uuid"]}}`**; `POST …/offices {"officeId":"seed-office-hq-…"}` → **400 `Invalid uuid`**; `POST /api/admin/users` `roleIds/officeIds` likewise. The admin UI posts exactly these ids → **role/office assignment from the UI is fully broken** against the seeded/real id set.

**Repro:**
```bash
curl.exe -s -b jar.txt -H "x-csrf-token: $csrf" -H "Content-Type: application/json" `
  -d '{"roleId":"seed-role-editor"}' http://localhost:3650/api/admin/users/<id>/roles
# expect: 200 role assigned  →  actual: 400 {"fieldErrors":{"roleId":["Invalid uuid"]}} (real ids are VarChar(50), not uuid)
```

- **Root cause:** `addRoleSchema`/`addOfficeSchema` + `directUserCreateSchema` use `z.string().uuid()`, but role/office ids are `VarChar(50)` non-uuid strings (no create-role API exists; all roles are seeded). The **identical bug was already found and fixed for offices** (`schemas/office.ts:4-9`, `z.string().min(1).max(50)`, with an explanatory comment) — the **users** module was missed.
- **Impact:** Admins cannot assign roles or offices to any user through the API/UI — a core admin capability is dead.
- **Fix:** Replace `.uuid()` with `z.string().min(1).max(50)` in `admin-user.ts` for `roleId`/`officeId`/`roleIds`/`officeIds`, matching the offices fix.
- **Verification:** CONFIRMED (both verifiers; one corrected a minor "no default" inaccuracy — immaterial since no create-role endpoint exists).
- **Where:** `apps/web/src/server/http/schemas/admin-user.ts:14-15,63,69`
- **Acceptance test:** `POST /api/admin/users/<id>/roles with a real seeded non-uuid roleId (e.g. seed-role-editor) returns 200 and persists the assignment (same for offices and direct user-create roleIds/officeIds)`

### [TOT-P1-008] [P1 · Medium] Functional · Portal routes using an `@ga10/shared` Zod schema return 500 (not 400) on invalid input (shared: SHARED-002)
- **What:** `POST /api/portal/login {"usernameOrEmail":"ana.rivera11"}` (no password) → **500**; `POST /api/portal/help/tickets {"subject":"x","body":"short"}` → 500; `PATCH /api/portal/profile {"phone":12345}` → 500; `PATCH /api/portal/settings/appearance {"theme":"neon-pink","preferredLanguage":"zz"}` → 500. Inline-schema routes (web's own zod) correctly 400, e.g. `GET /api/portal/help/tickets?page=0` → 400 `fieldErrors.page`.

**Repro:**
```bash
curl.exe -s -o NUL -w "%{http_code}`n" -H "Content-Type: application/json" `
  -d '{"usernameOrEmail":"ana.rivera11"}' http://localhost:3650/api/portal/login
# expect: 400 field errors (password required)  →  actual: 500 (shared ZodError not instanceof the route's imported ZodError)
```

- **Root cause:** Same `instanceof ZodError`-across-the-Next-bundle-boundary as the form-engine P1: shared schemas' `ZodError` is not an instance of the route's imported `ZodError`, so the `if (e instanceof ZodError)` branch in both the route `catch` and `withPortalAuth` is skipped → generic 500.
- **Impact:** Not a bypass (parse still throws, nothing persists) but it destroys field-level error feedback and floods monitoring with false `internal` errors across login/signup/forgot/reset/change-password/tickets/profile/settings — i.e. the entire beneficiary-facing surface.
- **Fix:** Same structural fix as the form-engine P1 (detect `ZodError` structurally / single shared zod instance); apply in `withPortalAuth` and the per-route catches.
- **Verification:** CONFIRMED (both verifiers; valid ticket POST returns 201, isolating the 500 to the validation-error path).
- **Where:** `apps/web/src/server/http/with-portal-auth.ts:167` + each portal route's local `catch`
- **Acceptance test:** `POST /api/portal/login (and help/tickets, profile, settings/appearance) with an invalid body returns 400 with field-level errors, never 500`

See [shared-issues](shared-issues.md#shared-002).

### P2 · Low (Functional)

- **[TOT-P2-004]** **[P2 · Low] Reports · `POST /api/reports/templates` returns 500 on malformed JSON** — `createSchema.parse(await req.json())` with no try/catch; the `req.json()` `SyntaxError` bubbles to a generic 500 (the `generate` route wraps it → 400). Fix: wrap `req.json()` and map to 400 `invalid_json`. — `apps/web/src/app/api/reports/templates/route.ts:19`
  - **Acceptance test:** `POST /api/reports/templates with a malformed JSON body returns 400 invalid_json, not 500`
- **[TOT-P2-005]** **[P2 · Low] Reports · `/api/reports/verify/<hash>` + `/api/reports/pki/crl` 401 anonymously** — both handlers are documented public (CRL / hash-verify) but omitted from `PUBLIC_PATHS`. Limited real impact (the user-facing `/verify` page queries Prisma directly), but contradicts the public contract and blocks any external PKI verifier. — `apps/web/src/middleware.ts:81` (shared: SHARED-004)
  - **Acceptance test:** `anonymous GET /api/reports/verify/<hash> and /api/reports/pki/crl return 200 (added to PUBLIC_PATHS), not 401`
  - See [shared-issues](shared-issues.md#shared-004).
- **[TOT-P2-006]** **[P2 · Low] Catalogs · Invalid parent reference surfaces as raw 500** (create/update/reorder-tree don't validate `parentCatalogId` existence before the FK write; the sibling `/deps` endpoint validates → 404). **Corrected P1→P2 by verify** — fails safe/atomic, no partial persist; it's a wrong-status/leaked-error gap. Fix: validate parent existence → 404/400. — `apps/web/src/server/services/catalog.service.ts:139/203/318`
  - **Acceptance test:** `create/update catalog with a non-existent parentCatalogId returns 404/400, not a raw 500`
- **[TOT-P2-007]** **[P2 · Low] Catalogs · `activeOnly=false` returns ONLY-active rows** — `z.coerce.boolean()` coerces every non-empty string (`'false'`,`'0'`,`'true'`) to `true`, so no param value returns inactive items; only omitting it works (default `false`). A 200 with the wrong row-set. Fix: parse `activeOnly` as an explicit `'true'`/`'false'` enum, not `z.coerce.boolean()`. — `apps/web/src/server/http/schemas/catalog.ts:74`
  - **Acceptance test:** `GET /api/catalogs?activeOnly=false returns inactive rows (param parsed as a 'true'/'false' enum, not z.coerce.boolean)`
- **[TOT-P2-008]** **[P2 · Low] Beneficiaries · Malformed/invalid advanced `filter` silently swallowed** → full (scope-limited) list, 200, no 4xx; a single bad condition drops the whole group. The client can't tell its filter was ignored. — `apps/web/src/server/http/schemas/list-query.ts:68-78`
  - **Acceptance test:** `an invalid/malformed advanced filter condition returns 400, not a 200 full (unfiltered) list`
- **[TOT-P2-009]** **[P2 · Low] Beneficiaries · Non-whitelisted field inside an AND group silently dropped** → result broader than the intended conjunction (e.g. `male AND password~zzz` returns all 5 male rows instead of 0). Correct security, silent UX. — `apps/web/src/server/repositories/_list/filter-groups.ts:91`
  - **Acceptance test:** `male AND password~zzz returns 0 rows (a non-whitelisted field rejects/empties the group), not all male rows`
- **[TOT-P2-010]** **[P2 · Low] Beneficiaries · ACL inconsistency** — `editor` role is **denied** beneficiary READ (403) while `viewer`/`auditor` read all 25. Likely an intentional Casbin policy-seed decision; enforcement fails closed correctly, but a write-capable role unable to read what it edits is suspicious. — casbin policy seed
  - **Acceptance test:** `the editor-role beneficiary READ policy is asserted explicitly (403 if intentional, 200 if not) so the inconsistency cannot drift unnoticed`
- **[TOT-P2-011]** **[P2 · Low] Admin · Users list cannot filter by role** — `USER_FILTER_FIELDS` omits `role`; an advanced filter on `role` silently returns all 16 rows (200) instead of erroring or filtering. — `apps/web/src/server/repositories/admin-user.repository.ts:32-40`
  - **Acceptance test:** `an advanced filter on user 'role' either filters the rows or 400s — it never silently returns all 16 rows`
- **[TOT-P2-012]** **[P2 · Low] Portal · Write schemas are non-strict** — unknown body fields silently accepted/dropped (an injected `beneficiaryId` is ignored — tenancy is NOT broken, it's derived from JWT claims). Deviates from the `.strict()` rule; latent risk if any future field is read from the body. — `packages/shared/src/schemas/portal.ts:146`
  - **Acceptance test:** `portal write schemas reject an unknown body key (e.g. injected beneficiaryId) with 400 (.strict())`
- **[TOT-P2-013]** **[P2 · Low] Forms · No route-test coverage** for `/api/forms/public/[token]` or `/api/form-engine/submit` — the two most security-sensitive entry points have zero route specs, which is exactly why the P0/P1s above survived. — (no `*.test.ts`)
  - **Acceptance test:** `add route specs for /api/forms/public/[token] and /api/form-engine/submit covering anonymous access + valid + invalid-body paths`
- **[TOT-P2-014]** **[P2 · Low] Gate · `pnpm format:check`** fails on 13 files (prettier parse errors on non-source files swept by the `**/*.md` glob).

---

## 3. UX

### [TOT-P2-015] [P2 · Low] UX · Widespread untranslated UI under the `es` locale (shared: SHARED-007)
- **What:** The `es` message bundle carries **~2179 `[TODO]` + ~90 `[NEEDS REVIEW]`** keys, and they leak to **visible** UI. `/beneficiaries/new` renders **7 visible** placeholders: `[TODO] Search…`, `[TODO] Gallium / [TODO] Beneficiaries / [TODO] Add beneficiary` (breadcrumb), `[TODO] Add beneficiary` (modal title), `[TODO] Create beneficiary` (submit), `[TODO] Ask the assistant ⌘J`. The dashboard chrome shows the same global `[TODO]` search/assistant strings.
- **Impact:** Materially degrades a Spanish deployment; entire modules (anonymizer, consent, form-engine, AI, DMS, invite) ship untranslated.
- **Fix:** Translate the `[TODO]`/`[NEEDS REVIEW]` keys in `apps/web/messages/es.json` (and peers); add a CI gate failing on `[TODO]`-prefixed visible strings.
- **Acceptance test:** `a CI gate fails when any [TODO]/[NEEDS REVIEW]-prefixed key resolves to a visible string in the default es locale (e.g. /beneficiaries/new renders 0 placeholders)`

See [shared-issues](shared-issues.md#shared-007).

### [TOT-P2-016] [P2 · Low] UX · Beneficiaries — sort by a non-whitelisted field flips order
- `sort=password:asc` falls back to `createdAt` but **retains the `asc` direction**, so an unsupported sort silently inverts ordering (default is `createdAt DESC`) instead of being a no-op. Fix: when the sort field is rejected, reset both field and direction to the default. — `apps/web/src/server/repositories/_list/keyset.ts:108-109`
- **Acceptance test:** `sort=password:asc falls back to the default createdAt DESC (both field AND direction reset), not createdAt ASC`

---

## 4. UI

### [TOT-P2-017] [P2 · Low] UI · User avatar CSP-blocked on every authenticated page (shared: SHARED-005)
- **What:** The avatar resolves to a MinIO presigned URL on `http://localhost:9200/…`, but the page CSP `img-src 'self' data: blob: https:` allows only `https:` → the image is blocked (4 console errors per load) and the avatar falls back to initials. Observed live console string: *"Loading the image 'http://localhost:9200/ga10-dms/https%3A//i.pravatar.cc/150%3Fu%3Dadmin%40ga10.com?…' violates the following Content Security Policy directive: img-src 'self' data: blob: https:. The action has been blocked."*
- **Secondary defect:** the stored object key is **double-wrapped** — `ga10-dms/https%3A//i.pravatar.cc/150%3Fu%3Dadmin%40ga10.com` (a full URL stored as an S3 key; seed/storage layering bug).
- **Impact:** Broken avatars + console-error noise on every authed page. Likely dev-only for the CSP block (prod MinIO is https), but the `http:`-scheme gap and double-wrapped key are real.
- **Fix:** Either serve MinIO over https in dev or add the dev MinIO origin to `img-src`; fix the seed so the avatar key is a plain object key, not a wrapped URL.
- **Acceptance test:** `the avatar <img> from the MinIO origin loads under the page CSP (img-src includes the dev MinIO origin) and the stored avatar key is a plain object key, not a wrapped URL`

See [shared-issues](shared-issues.md#shared-005).

---

## Bugs the individual tests MISSED — the headline value

Every deep finding is `missedByTests`: reproduced against the live app, invisible to the existing unit/e2e suites.

- **Anonymous public-form unreachable (P0)**, **public-submit unvalidated (P1)**, **form-engine submit 500 (P1)** survived because **`/api/forms/public/[token]` and `/api/form-engine/submit` have ZERO route tests**. `buildResponseSchema` has unit tests, but nothing exercises the `instanceof`-catch wiring at the HTTP boundary.
- **`super_admin` 0-rows (P1)** — the suite asserts HTTP status/shape, never **cross-checks the row-set across two roles**; only an `admin` vs `super_admin` result-set diff exposes it.
- **User role/office assignment always 400 (P1)** — no test posts a **real seeded (non-uuid) id** through the assignment schema.
- **Portal shared-schema 500s (P1)** — portal route tests don't send **invalid** bodies, so the `instanceof`-across-the-bundle failure is never hit.
- **The silent-degradation P2s** (filter swallowing, `activeOnly` coercion, sort-direction flip, role-filter ignored) — existing specs assert **HTTP 200**, not that the **returned rows match the request**, so "200 with the wrong rows" passes.

## What was NOT tested before — now exercised

First interaction-level coverage produced by this run:

- **Anonymous flows with an empty cookie jar** — public form GET/POST, reports verify/CRL, every protected endpoint's real 401 (vs a cookie-carrying context that masks it).
- **Valid AND invalid payloads** at the HTTP boundary — form-engine submit, public submit, portal login/tickets/profile/settings, reports templates, catalogs create/update/reorder — surfacing the 500-not-400 + persist-garbage classes.
- **Combined-filter result-sets verified row-by-row** — beneficiaries AND/OR groups, admin users/alerts, reports datasource params — not just the HTTP status.
- **CRUD round-trips with DB read-back** (templates audit, catalogs read-after-delete-404, beneficiaries persist) and **role-scope cross-checks** (admin vs super_admin row counts).

## Cross-cutting themes

- **`instanceof ZodError` across the `@ga10/shared` bundle boundary** is a **single structural bug** causing 500-not-400 in **both** form-engine submit and the entire portal surface. One fix (structural error detection or a single shared zod instance) resolves a P1 in two modules.
- **`PUBLIC_PATHS` omissions** block 4 documented-public endpoints (`/f`, `/api/forms/public`, `/api/reports/verify`, `/api/reports/pki/crl`) — one of them a P0.
- **Role-name string matching** (`superadmin` vs the seeded `super_admin`) mis-scopes the wildcard admin in reports; audit every other role-name string-match.
- **Schema id-type drift** (`uuid()` vs `VarChar(50)`) broke office assignment once before (fixed) and still breaks role/office assignment in the users module.

## Modules covered / NOT covered

- **Deep-audited (6):** forms+form-engine, reports, beneficiaries, admin (offices/users/alerts/settings), portal, catalogs.
- **Gate-only (capped by the typecheck P0), not deep-audited:** the other ~30 API groups — activity-events, address-book, ai, analytics, dms, inbox, library, notifications, search, sync, dashboards, theme, telemetry, upload, etc. A deep pass on these would likely surface more (forms shows how much hides below page-load). Re-run a per-module deep audit on these once the build is green.

## Not run / skipped

- **`pnpm doctor:json`** — Windows ESM path crash (`ERR_UNSUPPORTED_ESM_URL_SCHEME`, raw `D:\` into dynamic `import()`); whole doctor stage skipped.
- **`pnpm knip:check`** — `knip` binary not installed.
- **DB schema↔migration drift** — not verified this run (shadow-DB/dotenv resolution friction); `prisma validate` ✓ and all relations present. Re-run with a reachable shadow DB to close it.
- **Destructive `db:reset` from scratch** — deferred (sandbox flagged the destructive op; the DB was already seeded & healthy, migrations-from-scratch verified by a recent run). Seed integrity confirmed non-destructively via row counts instead.
- **Full e2e matrix / cross-browser / portal-content visual** — out of scope this run.

## Recommended fix order

1. **ioredis dedupe** → unblocks the typecheck P0 and likely several type-driven issues (`pnpm.overrides` not deduping bullmq's nested ioredis; align to the pinned version).
2. **`PUBLIC_PATHS` + public-submit validation** (the two forms findings) — fix together so the anonymous flow opens *with* server-side validation, never one without the other.
3. **Structural `ZodError` detection** — one fix clears the form-engine + portal 500-not-400 P1s.
4. **`super_admin` role-name match** (reports office-scope) and **`admin-user` id schema** (`.uuid()` → `min(1).max(50)`).
5. **The P2 silent-degradation + i18n + CSP** batch.
