# QA Audit Report — Gallium (`@ga10/web`) — Module: form-engine

- **Scope:** Per-module — **form-engine** (authoring/workbench + runtime + public + AI + files; ~54 endpoints under `/api/form-engine/**`, `/api/forms/**`, `/api/admin/standalone-forms/**`) — higher-depth, 4 scoped lenses.
- **Branch / commit:** `feat/skill-qa` @ `858b8958`
- **App under test:** live dev server on http://localhost:3650; docker stack healthy; DB seed — 3 `form_definition`, 4 `fe_workbench_form`, 4 `form_standalone`.
- **Method:** repo-wide deterministic gate (carried) → form-engine deep pass via 4 lens agents (authoring/publish · runtime/public/submit · auth/anon/IDOR · AI/files/UX) driving the real HTTP API as admin + an anonymous jar, with DB read-back + server-log inspection → adversarial verify.
- **Severity bands:** every finding shows the level↔band pair — **P0 · High**, **P1 · Medium**, **P2 · Low**.
- **⚠️ Verification caveat:** the dedicated **Stage E (adversarial verify) could not complete — the agent session hit its usage limit**, and the **Lens C (auth/IDOR) probe died mid-response**. The publish-500 and authed-submit-500 findings **were** dedicated-verifier-CONFIRMED (they ran before the limit). The **2 P0s and the confused-deputy file read are probe-level**, but each P0 was **independently reproduced by 2 lenses** (Lens B + Lens D) with live HTTP + DB read-back. Treat the 2 P0s as high-confidence; re-run a clean adversarial pass to formally close them and to cover the IDOR surface (see *Not run*).
- **Run cost:** 22 agents, ~694k agent tokens, ~34 min (Probe complete; Verify aborted on session limit).

> **Line-number caveat:** line numbers below are as-of commit `858b8958` and may have drifted across later commits. The **function/symbol name is the primary anchor**; the line number is a hint — locate by symbol, not by line.

## Verdict: ⛔ BLOCKED — 2× P0 (the module's own) + 1× P0 (repo-wide gate)

Unlike the other per-module runs (blocked only by the gate), **form-engine has its own 2 P0** — the **anonymous public-form flow is dead** and the **public submit is unvalidated** — both **re-confirmed still-unfixed** from the total run. Plus **3 P1** (publish is 100% broken on default data; authed submit 500-not-400; a confused-deputy file read). The repo-wide typecheck **P0 · High** also still applies.

| Layer | P0 · High | P1 · Medium | P2 · Low |
| --- | --- | --- | --- |
| DB | 0 | 0 | 0 |
| Functional | 2 | 3 | 2 |
| UX | 0 | 0 | 0 |
| UI | 0 | 0 | 1 |
| **Module total** | **2** | **3** | **3** |

**Totals — High: 2 · Medium: 3 · Low: 3** (module). Including the repo-wide gate: **High: 3 · Medium: 6 · Low: 4**.

> **Healthy (verified by the probes):** the **authoring layer** is solid — workbench create/read/update (PUT autosave), undo/redo (DB-verified schema reversion + replay), version snapshot + restore, approve, catalog/components/services/templates CRUD; **input validation across every writable authoring route is strict** (unknown keys/bad enums/types/missing-required → 400, malformed JSON → 400, **no 500s**, nothing schema-invalid persisted); **RBAC enforced** (viewer/editor/auditor → 403 on read/author/publish). The **9 AI routes are well-gated** (anon → 401, no-CSRF → 403, `ai.form-builder-nl` capability → 403, per-user burst + daily rate-limit) and **leak no beneficiary PII** to the model or `ai_prompt_log` (token counts only). Runtime reads (`/api/forms/definitions`, `resolve/[formId]`, `pending-validation`) → authed 200 / anon 401. Upload size-cap + binary-signature rejection (exe blocked) work.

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

---

## 1. DB

No DB-integrity findings (the file magic-byte issue is classified under Functional below).

## 2. Functional

### P0 · High

### [FE-P0-001] [P0 · High] Functional · Anonymous public-form flow is unreachable — `/f/[token]` + `/api/forms/public/[token]` missing from middleware `PUBLIC_PATHS` (shared: SHARED-004)
- **What:** Mint a standalone token (admin: `POST /api/admin/standalone-forms/<id>/token` → 201 `{token, url:/f/<token>}`), then with an **empty cookie jar**: `GET /api/forms/public/<token>` → **401 `unauthorized`**, `GET /f/<token>` → **307 → /login?next=…**. In a clean browser the `/f` shell renders but its client fetch is 401'd → "Formulario no disponible — error: unauthorized", even with a brand-new unconsumed token.
- **Repro:**
```bash
# Admin mints a token (admin cookie jar + CSRF from a prior admin login):
curl.exe -s -b cookies-admin.txt -H "x-csrf-token: $CSRF" -X POST http://localhost:3650/api/admin/standalone-forms/<id>/token
# → 201 {"token":"<token>","url":"/f/<token>"}

# Anonymous recipient — EMPTY cookie jar:
curl.exe -s -i -b emptyjar.txt http://localhost:3650/api/forms/public/<token>
# expect: 200 form schema → actual: 401 {"error":"unauthorized"}
curl.exe -s -i -b emptyjar.txt http://localhost:3650/f/<token>
# expect: 200 form shell → actual: 307 Location: /login?next=…

# Browser: open /f/<token> in a fresh private window
# expect: form renders → actual: "Formulario no disponible — error: unauthorized"
```
- **Root cause:** `middleware.ts` `PUBLIC_PATHS` (lines 81-123) lists `/public-reports`, `/library/ql`, `/verify`… but **neither `/api/forms/public` nor `/f`**, so `isPublic()` returns false and the staff edge-gate blocks the request before the handler. `anonymousAllowed=true` standalones exist in seed.
- **Impact:** the entire token-gated public-form feature is **dead for external recipients** — the whole point of standalone forms.
- **Fix:** add `/f` and `/api/forms/public` to `PUBLIC_PATHS`.
- **Verification:** **reproduced firsthand by 2 lenses (B + D)** with live 401/307 + clean-browser console; the dedicated Stage-E verify did not run (session limit). High confidence (same P0 the total run found; still unfixed).
- **Acceptance test:** `anonymous GET /api/forms/public/<validToken> with an empty cookie jar returns 200 (not 401), and GET /f/<token> returns 200 (not 307→/login)`
- **Shared:** See [shared-issues](../shared-issues.md#shared-004).
- **Where:** `apps/web/src/middleware.ts:81-123`

### [FE-P0-002] [P0 · High] Functional/Security · Public submit persists schema-invalid + unknown fields with NO server-side validation
- **What:** `POST /api/forms/public/<token>` with `{"values":{"full_name":12345,"evil_unknown":"x","phone":{"nested":"obj"}}}` (required `full_name` sent as number; required `email` **omitted**; unknown field; object for a text field) → **200 `{responseId}`**; DB read-back: `form_response.values` = the garbage **verbatim**, `user_id NULL`. (Reproduced twice across lenses with different junk payloads.)
- **Repro:**
```bash
# Anonymous public submit with garbage — EMPTY cookie jar:
curl.exe -s -i -b emptyjar.txt -H "content-type: application/json" -X POST http://localhost:3650/api/forms/public/<token> -d '{"values":{"full_name":12345,"evil_unknown":"x","phone":{"nested":"obj"}}}'
# expect: 400 field errors (full_name not string, email required, unknown key rejected) → actual: 200 {"responseId":"<id>"}

# DB read-back:
docker exec ga10-postgres psql -U ga10 -d ga10 -c "SELECT values, user_id FROM form_response WHERE id='<responseId>';"
# expect: no row / rejected → actual: values = garbage verbatim, user_id NULL
```
- **Root cause:** `submitStandaloneSchema` is `z.object({ values: z.record(z.string(), z.unknown()) }).strict()` — `values` accepts any shape — and `submitStandalone()` writes `input.values` straight to the DB **without `buildResponseSchema`** (unlike the authed `submit.service.ts`).
- **Impact / exploitability:** **exploitable TODAY by any authenticated staff of any role** (viewer/auditor included) — the middleware passes any valid staff JWT to `/api/forms/public/*` and the handler does **no role/scope check**, so a low-priv user can spray garbage/unknown-field responses into any `anonymousAllowed` standalone. **Becomes fully anonymous-exploitable the instant the P0 above is fixed** — fix both together (add `buildResponseSchema` before opening `PUBLIC_PATHS`).
- **Fix:** in `submitStandalone()`, build `buildResponseSchema(fields).strict()` from the bound form definition and `parse()` `values` before persisting.
- **Verification:** **reproduced firsthand by 2 lenses (B + D)** with DB read-back; dedicated Stage-E verify did not run (session limit). High confidence.
- **Acceptance test:** `POST /api/forms/public/<token> with {values:{full_name:12345,evil_unknown:'x'}} returns 400 and no form_response row is written`
- **Where:** `apps/web/src/server/http/schemas/standalone-forms.ts:68` + `apps/web/src/server/services/standalone-forms.service.ts:383-439`

### P1 · Medium

### [FE-P1-001] [P1 · Medium] Functional · Publish pipeline 500s and rolls back entirely for any form with a checkbox/switch field — publish is non-functional on default seed data
- **What:** `POST /api/form-engine/publish {}` as admin → **500 `internal`**. Server log: Prisma error **`42883` "function max(boolean) does not exist"** thrown from `createOrReplacePivotView` inside the publish `$transaction`. The active "General" component has **3 of 4** seed forms with a checkbox field, so publish always hits one and the **whole transaction rolls back** (DB read-back: `form_definition` unchanged at the 3 pre-existing runtime forms, **zero `fmpv_` matviews**, no workbench form lowered to runtime).
- **Repro:**
```bash
# Admin publish (admin cookie jar + CSRF):
curl.exe -s -i -b cookies-admin.txt -H "x-csrf-token: $CSRF" -H "content-type: application/json" -X POST http://localhost:3650/api/form-engine/publish -d '{}'
# expect: 200 (workbench forms lowered to form_definition) → actual: 500 {"error":"internal"}
# Server log: Prisma 42883 "function max(boolean) does not exist" in createOrReplacePivotView

# Prove the aggregate gap:
docker exec ga10-postgres psql -U ga10 -d ga10 -c "SELECT MAX(true::boolean);"   # → ERROR 42883
docker exec ga10-postgres psql -U ga10 -d ga10 -c "SELECT bool_or(true::boolean);" # → t (intended aggregate)

# Read-back proves full rollback:
docker exec ga10-postgres psql -U ga10 -d ga10 -c "SELECT matviewname FROM pg_matviews WHERE matviewname LIKE 'fmpv_%';"
# expect after success: new fmpv_ rows → actual: zero rows
```
- **Root cause:** `pivot-view.service.ts:94` emits `MAX(CASE WHEN … THEN fv.value_text::BOOLEAN END)` for checkbox/switch fields, but Postgres has **no `max(boolean)` aggregate** (verified: `SELECT MAX(true::boolean)` → ERROR 42883; the intended aggregate is `bool_or`). **Secondary latent defect** at `publish.service.ts:575`: the **raw authoring schema** (filtered only by `type!=='title'`) is fed to the pivot builder, so layout containers (row/column/tabs/accordion/wizard) arrive with `key===undefined` → `assertSafeFieldKey(undefined)` coerces to the string `'undefined'` → duplicate `AS "undefined"` columns that would break `CREATE MATERIALIZED VIEW` even after the boolean fix.
- **Impact:** the **core authoring → runtime "Publish" workflow is 100% broken on default data** — no workbench form can be lowered to a runtime `form_definition`. Admin-gated, throws cleanly, rolls back atomically (no data loss).
- **Fix:** use `bool_or(...)` for boolean pivot columns (and feed the **lowered/flattened** schema, not the raw authoring schema, to the pivot builder).
- **Verification:** **CONFIRMED by both dedicated verifiers** (ran before the session limit) — live 500 + `42883` in the log + `SELECT MAX(true::boolean)` failing + `bool_or` succeeding + full-rollback DB read-back.
- **Acceptance test:** `publishing the default seed workbench form (which has a checkbox field) returns 200 and creates an fmpv_ matview — no 42883 max(boolean) error`
- **Where:** `apps/web/src/server/services/form-engine/pivot-view.service.ts:94` (+ `publish.service.ts:575`)

### [FE-P1-002] [P1 · Medium] Functional · Authed `/api/form-engine/submit` returns 500 (not 400) on schema-invalid input (shared: SHARED-002)
- **What:** Valid submit (`seed-form-contact-…`, `{full_name,email}`) → 200 + persists; schema-invalid (`{full_name:123}` / missing-required) → **500 `internal`** (no field errors). The route envelope schema only validates `values: z.record(z.unknown())`; the per-field `buildResponseSchema(...).parse()` throws in the service.
- **Repro:**
```bash
# Valid (admin cookie jar + CSRF):
curl.exe -s -i -b cookies-admin.txt -H "x-csrf-token: $CSRF" -H "content-type: application/json" -X POST http://localhost:3650/api/form-engine/submit -d '{"formId":"seed-form-contact-…","values":{"full_name":"A","email":"a@b.com"}}'
# → 200 + persists

# Schema-invalid:
curl.exe -s -i -b cookies-admin.txt -H "x-csrf-token: $CSRF" -H "content-type: application/json" -X POST http://localhost:3650/api/form-engine/submit -d '{"formId":"seed-form-contact-…","values":{"full_name":123}}'
# expect: 400 with field-level errors → actual: 500 {"error":"internal"} (no field errors)
```
- **Root cause:** `submit.service.ts:96-104` catches with `e instanceof z.ZodError` using **web's** zod, but `buildResponseSchema` (`@ga10/shared`) throws **shared's** zod's `ZodError` — two physically-installed zod copies (`zod@3.23.8` + `3.25.76` in `node_modules/.pnpm`), so the cross-realm `instanceof` is false, the error re-throws, and `withAuth` maps it to a generic 500. (Same `instanceof`-across-the-bundle class as the portal 500s.)
- **Impact:** clients get no field-level errors and the response looks like a server crash; monitoring fills with false `internal` errors. Invalid input does **not** persist (the 500 fires before the transaction), so it's a contract/robustness bug, not a data bypass.
- **Fix:** detect `ZodError` structurally (`err?.name === 'ZodError'` / `.flatten`) or dedupe zod to a single instance — one fix also clears the portal/form 500s.
- **Verification:** **CONFIRMED by dedicated verifiers** (one weighed P2 for no-data-impact; the rubric's "500-instead-of-400 = P1" holds it at P1).
- **Acceptance test:** `POST /api/form-engine/submit with a schema-invalid value (e.g. {full_name:123}) returns 400 with field-level errors, not 500`
- **Shared:** See [shared-issues](../shared-issues.md#shared-002).
- **Where:** `apps/web/src/server/services/form-engine/submit.service.ts:96-104`

### [FE-P1-003] [P1 · Medium] Functional/Security · Confused-deputy file read — `/api/form-engine/files/[fileId]` presigns ANY key in the shared bucket with only a coarse role check
- **What:** `GET /api/form-engine/files/[fileId]` does `key = decodeURIComponent(params.fileId)`, enforces only `form-engine read`, then `storage.presign(key,'get',60)` → **302** to `http://localhost:9200/ga10-dms/<key>?X-Amz-Signature=…`. There is **no object ownership / createdBy / scope check**, and the app uses a **single shared `ga10-dms` bucket** for beneficiary documents, library files, and form-export jobs. So a form-engine author can presign-read **any object in the bucket whose key they know/guess**, bypassing the owning module's ACL.
- **Repro:**
```bash
# A form-engine author (only `form-engine read`) presigns an arbitrary bucket key (URL-encoded):
curl.exe -s -i -b cookies-author.txt "http://localhost:3650/api/form-engine/files/beneficiaries%2F<someId>%2Fdoc.pdf"
# expect: 403/404 (key not owned by caller) → actual: 302 Location: http://localhost:9200/ga10-dms/beneficiaries/<someId>/doc.pdf?X-Amz-Signature=…
```
- **Impact:** broken object-level authorization → cross-module file read (beneficiary docs / library / exports) for anyone with `form-engine read`. (A live cross-module library fetch 404'd only because the dev seed inserts library DB rows **without** uploading the physical objects — the presign/authz gap itself is real.)
- **Fix:** scope the file lookup to the caller's own form-engine file rows (validate the `fileId` is an owned/scoped `fe_file` record) before presigning; never presign an arbitrary client-supplied key.
- **Verification:** **probe-level** (live 302 of an arbitrary key + code path); the dedicated Stage-E verify did not run (session limit) — re-verify in a clean pass.
- **Acceptance test:** `GET /api/form-engine/files/<key-not-owned-by-caller> returns 403/404, not a 302 presign to ga10-dms`
- **Where:** `apps/web/src/app/api/form-engine/files/[fileId]/route.ts`

### P2 · Low (Functional)

- **[FE-P2-001]** [P2 · Low] File-upload magic-byte bypass for signature-less payloads + no synchronous AV (shared: SHARED-006) — `files/route.ts`: `fileTypeFromBuffer` returns `undefined` for content with no binary signature (text/HTML/SVG/CSV/JS), so the `if (detected && !allow.has(detected.mime))` check is skipped and the **client-declared mime is trusted**. Live: `<script>…</script> not a pdf` uploaded as `application/pdf` → **201** (stored as application/pdf). A real MZ exe disguised as `.pdf` **is** rejected (`mime_mismatch`). No AV in the request path (deferred to a best-effort worker). Same class as the dms/avatar upload gap. **Acceptance test:** `uploading a text/HTML payload with client-declared mime application/pdf is rejected (not stored as application/pdf)`. See [shared-issues](../shared-issues.md#shared-006). — `apps/web/src/app/api/form-engine/files/route.ts`

## 3. UX

No standalone UX findings (the public-form dead-end is captured as the P0 above; AI routes + authed workbench showed no CSP/console violations).

## 4. UI

### [FE-P2-002] [P2 · Low] UI/i18n · Pervasive ES `[TODO]`/`[NEEDS REVIEW]` leakage across form-engine — 1066 keys render literal English (shared: SHARED-007)
- **What:** `es.json` has **1066** form-engine/forms/standalone keys with markers (**90 `[NEEDS REVIEW]` + 976 `[TODO]`**), untranslated. Live render of `/admin/form-engine` in ES: the browser **tab title** `[NEEDS REVIEW] Form Engine — Gallium Admin`, H1 `[NEEDS REVIEW] Form Engine`, nav tabs, buttons (`[TODO] Publish to runtime`, `[TODO] Components`, `[TODO] New component`, `[TODO] Active forms`), search `[TODO] Search…`. The runtime renderer keys (`forms.renderer.submit/required/restore/dismiss = [TODO] …`) would also leak on the **public form** itself.
- **Repro:**
```bash
# Browser, ES locale:
# 1. Set the app language to Español (or visit /es/admin/form-engine).
# 2. Open /admin/form-engine.
# expect: Spanish labels → actual: tab title "[NEEDS REVIEW] Form Engine — Gallium Admin", H1 "[NEEDS REVIEW] Form Engine",
#   buttons "[TODO] Publish to runtime" / "[TODO] Components" / "[TODO] New component", search "[TODO] Search…"
# 3. Open the public form /f/<token> in ES → renderer keys "[TODO] …" (submit/required/restore/dismiss) leak to end users.
```
- **Fix:** translate the `formEngine.*` / `forms.*` keys in `es.json` (+ peers) and re-publish; the renderer keys are highest-priority (user-facing on the public form).
- **Acceptance test:** `rendering /admin/form-engine and the public form /f/<token> in ES contains no literal [TODO] or [NEEDS REVIEW] markers`
- **Shared:** See [shared-issues](../shared-issues.md#shared-007).
- **Where:** `apps/web/messages/es.json` (1066 form-engine keys)

---

## Bugs the individual tests MISSED — the headline value

Many `form-engine-*.spec.ts` exist, yet every finding is `missedByTests`:

- **2 P0 public-form bugs** — the specs run authed (or mock the token), so the **empty-cookie-jar** reachability + the **unvalidated public submit** are never exercised; only an anonymous/clean-context probe with DB read-back exposes them.
- **Publish-500 (P1)** — no spec publishes the **default seed forms** end-to-end against a real Postgres (the `max(boolean)` aggregate error only fires on a checkbox field at `CREATE MATERIALIZED VIEW` time).
- **Authed submit 500 (P1)** — specs submit **valid** payloads; none assert the **error status/shape** for a schema-invalid body.
- **Confused-deputy file read (P1)** — no spec requests an **arbitrary/foreign key** through the files route.

## What was NOT tested before — now exercised

- The **anonymous public** flow with a real minted token + empty cookie jar (reachability + submit validation + DB read-back).
- The **publish → lowerSchema → form_definition + pivot matview** pipeline against real Postgres (surfacing the `max(boolean)` rollback).
- **Valid vs invalid** authed submit (500-not-400) and **file-upload** disguise/AV behavior.
- The **9 AI routes** for auth/CSRF/rate-limit/PII (all healthy).

## Cross-cutting themes

- **The 2 public-form P0s persist across runs** (total → form-engine) — they are the single most important fix in the app: open `PUBLIC_PATHS` **and** add server-side `buildResponseSchema` validation **together**, never one without the other.
- **`instanceof ZodError` across the `@ga10/shared` bundle** strikes again (form-engine submit, like the portal) — one structural fix (single zod instance / structural error detection) clears all of them.
- **Single shared MinIO bucket + per-module presign without object-scope** is a recurring authZ gap (form-engine files here; same bucket as dms/library) — file access needs object-level ownership checks, not just a coarse role.
- **`[TODO]` i18n in the default ES locale** recurs at scale (1066 keys here, plus consent/dms/beneficiaries) — and the renderer keys leak onto the **public form** users see.

## Modules covered / NOT covered

- **Deep-audited:** form-engine authoring/workbench (CRUD/undo/redo/versions/publish), runtime (submit/resolve/definitions), public/standalone (token + public submit), AI (9 routes), files/upload. 
- **NOT covered this run (re-run needed):** the **Lens C IDOR surface** (the probe died mid-response) — `pdf/[responseId]`, `responses/[responseId]/amendments`, `workbench-forms/[formId]/responses(+export)`, `export-jobs/[jobId]/download`, `analytics/[formId]` cross-scope reads were **not** exercised. Also the **adversarial Stage E** for the 2 P0s + confused-deputy was not run (session limit).

## Not run / skipped

- **Stage E (adversarial verify)** — aborted on the agent **session usage limit**; publish-500 + authed-submit-500 were verified before the limit, the rest are probe-level (the 2 P0s independently reproduced by 2 lenses). **Re-run a clean adversarial pass** to formally close the P0s and cover the IDOR surface.
- `pnpm doctor:json` (Windows ESM crash), `pnpm knip:check` (not installed), DB drift — carried from the gate.

## Recommended fix order

1. **The 2 public-form P0s — together:** add `/f` + `/api/forms/public` to `PUBLIC_PATHS` **and** add `buildResponseSchema` validation (+ a role/scope guard) to `submitStandalone()` in the **same** change (opening the path without validation = anonymous bypass).
2. **Publish pipeline (P1):** `MAX(boolean)` → `bool_or`, and feed the lowered schema (not raw authoring) to the pivot builder — unblocks the entire authoring→runtime workflow.
3. **`instanceof ZodError` (P1):** structural error detection / single zod — fixes form-engine submit + the portal 500s at once.
4. **Confused-deputy file read (P1):** object-level ownership check before presign.
5. **P2s:** file magic-byte/AV (shared with dms/avatar), and the 1066-key ES i18n (renderer keys first — they hit the public form).
6. Repo-wide gate (ioredis dedupe → typecheck P0).
7. **Re-run the IDOR lens + a clean adversarial verify** for this module.
