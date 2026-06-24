# QA Audit Report — Gallium (`@ga10/web`) — Module: beneficiaries

- **Scope:** Per-module — **beneficiaries** (higher-depth: 4 distinct lenses over all 39 endpoints incl. the untested sub-resources, search, bulk, export)
- **Branch / commit:** `feat/skill-qa` @ `4dd063e8`
- **App under test:** live dev server on http://localhost:3650; docker stack healthy; DB seeded — 25 beneficiaries (office NORTH 13 / SOUTH 12 / HQ 0).
- **Method:** repo-wide deterministic gate (carried from the same-commit total run) → beneficiaries deep pass via 4 lens agents (CRUD+validation · filters/sort/pagination/search/bulk/export · auth/anon/role-scope/IDOR · UX-UI) driving the real HTTP API with cookie jars + CSRF + DB read-back → 12 adversarial verifiers.
- **Run cost:** 18 agents, ~1.1M agent tokens, ~43 min for the deep pass.

## Verdict: ⛔ BLOCKED — 1× P0 (repo-wide gate)

The **module itself has 0 P0** but **5 confirmed P1** (2 security, 3 i18n/UX correctness). The ship-blocker is the **repo-wide typecheck P0** carried from the gate. The depth pass paid off: the prior total run rated beneficiaries "healthy, only P2 nits" — hitting the **sub-resources, `/search`, and `/bulk`** surfaced a real PII leak and a latent cross-office IDOR the breadth pass missed.

| Layer | P0 · Alta | P1 · Media | P2 · Baja |
| --- | --- | --- | --- |
| DB | 0 | 0 | 2 |
| Functional | 0 | 3 | 7 |
| UX | 0 | 0 | 1 |
| UI | 0 | 2 | 4 |
| **Module total** | **0** | **5** | **14** |

**Totals — Alta: 0 · Media: 5 · Baja: 14** (module). The ship-blocker is the repo-wide gate's **1× Alta** (typecheck).

Adversarial verify **corrected 2 candidates down** (forms `markCompleted` cross-beneficiary P1→P2; `[TODO]` CTA P1→P2) and **confirmed all 5 P1** with live re-runs.

---

## Gate (Stage A) — repo-wide, carried from the same-commit total run

| Check | Result | Sev |
| --- | --- | --- |
| `pnpm typecheck` | **98 errors** — duplicate `ioredis`/bullmq `TS2345` (`pnpm.overrides` doesn't dedupe bullmq's nested ioredis); `tsc --noEmit` exits 2 → build blocked | **P0 · Alta** |
| `pnpm lint` | 8 errors / 1342 warnings / 256 infos | P1 · Media / P2 · Baja |
| `pnpm test` | 4 failed (`session-channel` BroadcastChannel/jsdom), 2425 passed | P1 · Media |
| root `db:*` scripts | broken on pnpm 9.15 (missing `exec`) | P1 · Media |
| `db-checks.mjs` | `prisma validate` ✓; 36 destructive-DDL warns; drift unverified | P2 · Baja |
| doctor:json / knip | Windows ESM crash / not installed | Not run |

> Gate unchanged vs `4dd063e8` (no app-code changed since the total run; only the skill/gitignore/memory). Re-running typecheck would reproduce the same 98 errors.

---

## 1. DB

### [P2 · Baja] DB · Enrollment `update` clobbers existing `notes` to NULL on partial update
- **What:** Enrollment created with `notes='qa'`; `PATCH …/enrollments/<id> {action:'update', recommendedBy:'QA'}` (no `notes` sent) → 200; DB read-back: `notes` is now NULL, the pre-existing value silently wiped.
- **Root cause:** `updateEnrollmentMetadataService` is called with `notes: body.notes ?? null`, so any omitted field is overwritten with null instead of preserved — PATCH semantics violated.
- **Impact:** A recommendedBy-only edit from the UI destroys existing enrollment notes. Data-loss footgun.
- **Fix:** Only set fields present in the body (`...(body.notes !== undefined && { notes: body.notes })`).
- **Where:** beneficiary enrollment service (`updateEnrollmentMetadataService`).

### [P2 · Baja] DB · Bulk `update_status` persists an arbitrary unvalidated status string
- **What:** `POST /api/beneficiaries/bulk {type:update_status, ids:[…], status:'frozen_garbage_XYZ'}` → 200 `affected=1`; read-back shows `status='frozen_garbage_XYZ'`. The same value via single `PUT /api/beneficiaries/<id>` → **400**. A non-enum status row is then silently excluded from both `status=active` and `status=inactive` filters.
- **Root cause:** `bulkBeneficiarySchema.update_status` uses `status: z.string().max(50)` while the single PUT uses `z.enum(['active','inactive'])`. `updateMany` also lacks a `softDelete:false` guard (can flip status on trashed rows).
- **Fix:** Use the same status enum in the bulk schema; add the `softDelete:false` guard.
- **Where:** `apps/web/src/server/http/schemas/beneficiary.ts:83`; service `beneficiary.service.ts:451-456`.

---

## 2. Functional

### P1 · Media

### [P1 · Media] Functional/Security · PII column-ACL bypass — viewer/auditor get beneficiary email via `/search` (stripped on list + export)
- **What:** `GET /api/beneficiaries/search?q=a&limit=5` as **viewer@ga10.com** and **auditor@ga10.com** → 200 with the `email` key present and **real values on 5/5 rows** (`pedro.cruz@ga10.com`, …). The same roles' `GET /api/beneficiaries` omit `email`, and `GET /api/beneficiaries/export` CSV has no Email column and zero `@ga10` strings.
- **Root cause:** `COLUMN_VISIBILITY.beneficiaries` marks `email` sensitive with `rolesAllowedSensitive=[super_admin,admin,editor]` (viewer/auditor excluded). `searchBeneficiariesService` selects `email: true` and applies **neither `getHiddenColumnsForRole` nor `stripHiddenColumns`** — unlike `createListService` and `exportBeneficiariesService`.
- **Impact:** Genuine PII (email) leak to read-only/audit roles through one unstripped endpoint. Real, not latent.
- **Fix:** Apply the same `stripHiddenColumns(getHiddenColumnsForRole(role))` in `searchBeneficiariesService` that list/export use (or don't select `email` in search).
- **Verification:** CONFIRMED by both verifiers (reproduced live for viewer AND auditor; list/export confirmed to correctly strip).
- **Where:** `apps/web/src/server/services/beneficiary-search.service.ts:34`

### [P1 · Media] Functional/Security · Forms-assignment mutations skip office-scope AND ignore the URL beneficiary id (latent cross-office IDOR)
- **What:** `markCompleted` (PATCH), `deleteAssignment` (DELETE) and `mintAssignmentToken` (POST `/token`) look the assignment up **by `assignmentId` alone** with no office-scope check and no validation that `assignment.beneficiaryId === params.id`. Live (admin): `POST /api/beneficiaries/nonexistent-beneficiary-zzz/forms/<asg>/token` → **201 with a usable `/f/<token>`**; the same under a wrong-office beneficiary → 201; `PATCH /api/beneficiaries/nonexistent…/forms/<asg> {status:'completed'}` → 200, status flips on the real owner's record. A fake `assignmentId` → 404, proving the assignment is reached purely by id.
- **Root cause:** These three handlers enforce only the L1 ACL (`form:beneficiary:* update/delete`) and never pass `params.id` to the service; their siblings `saveDraft`/`submitForm`/`approveForm`/`rejectForm` DO call `assertBeneficiaryAccess`/`canApproveAssignment`. The token route's own comment claims "the route param is checked by the upstream service" — it is **false**.
- **Impact:** A leaf-office-scoped staff user holding `form:beneficiary:* update/delete` could mark-complete, hard-delete, or **mint a `/f/<token>` access token** for a form assignment of a beneficiary in **another office**. Not exploitable by the **current** seed roles (all in HQ, the parent of NORTH+SOUTH, so they legitimately reach both children) → **latent**; but the office-scope + param check is genuinely missing and the cross-beneficiary param confusion reproduces today. Authenticated-staff-only → P1 (not P0).
- **Fix:** In `markCompleted`/`deleteAssignment`/`mintAssignmentToken`, re-derive the beneficiary from the assignment and call `assertBeneficiaryAccess`, and reject when `assignment.beneficiaryId !== params.id` — mirror the scope-checked siblings.
- **Verification:** CONFIRMED by both verifiers (DELETE returned 403 for admin — lacks the `delete` grant — but the code path is identically unguarded for any role that has it).
- **Where:** `apps/web/src/server/services/beneficiary-form.service.ts:220 (markCompleted) / 235 (deleteAssignment) / 692 (mintAssignmentToken)`

### [P1 · Media] Functional/UX · Risk column exposes Sort + Filter controls the backend silently ignores
- **What:** The list renders a **Risk** column with a clickable sort caret and a "Filtrar · Risk" control, but the backend drops both. Live: `GET /api/beneficiaries?filter=<base64 riskLevelCt eq high>` → total **25** (real high count = 5) — the condition is silently dropped; `sort=riskLevelCt:asc` is byte-identical to `sort=createdAt:asc`. A whitelisted control (`genderCt`) correctly narrows to 8, proving the pipeline works and only `riskLevelCt` is ignored.
- **Root cause:** `catalogCol('riskLevelCt','Risk')` defaults `sortable:true`/`filterable:true`, but `BENEFICIARY_SORT_FIELDS` and `BENEFICIARY_FILTER_FIELDS` both **omit `riskLevelCt`**; the allowlist drops unknown fields silently (`filter-groups.ts:91`, keyset fallback).
- **Impact:** A user filtering "Risk = high" sees **all 25 rows with zero feedback** and may act on the wrong cohort — a silent correctness bug on a primary triage field.
- **Fix:** Either add `riskLevelCt` to the filter/sort whitelists, or set `sortable:false`/`filterable:false` on the Risk column so the UI doesn't offer dead controls; ideally also return a 400 when a client filters/sorts a non-whitelisted field.
- **Verification:** CONFIRMED by both verifiers (response key is `rows`; real high count 4–5, immaterial).
- **Where:** `apps/web/src/app/(dashboard)/beneficiaries/_browser-schema.tsx` + `apps/web/src/server/repositories/beneficiary.repository.ts:24,39`

### P2 · Baja (Functional)

- **[P2 · Baja] Bulk `affected` count always reports `ids.length`** regardless of rows actually mutated — `bulkBeneficiaryService` returns `{ affected: input.ids.length }` unconditionally; a bulk delete of a nonexistent UUID → 200 `affected=1`, 0 rows changed. Caller can't distinguish success from no-op. — `beneficiary.service.ts:459`
- **[P2 · Baja] Bulk schema requires UUID for `ids` and `assign_office.officeId`, incompatible with real non-UUID ids** — `z.array(z.string().uuid())` / `z.string().uuid()`, but real offices/records are `seed-office-south-…` / `seed-beneficiary-07-…`. Bulk assign-office and bulk ops on seeded records → **400**, even though a single PUT accepts those exact ids. (Same `uuid()`-vs-`VarChar(50)` class as the admin role/office-assignment P1 from the total run.) — `apps/web/src/server/http/schemas/beneficiary.ts:81-83`
- **[P2 · Baja] Three silent list-query degradations** (200 with broader/reordered result, no error): malformed/wrong-shape base64 `filter` swallowed → full scoped list; non-whitelisted field inside an AND group silently dropped → broader set; `sort=<non-whitelisted>:asc` falls back to `createdAt` but **retains the direction** → flipped order. — `list-query.ts:68-78`, `filter-groups.ts:91`, `keyset.ts:108-109`
- **[P2 · Baja] Out-of-scope/invalid `officeId` filter silently ignored** → falls back to the caller's full scope (200, not 400/403). For a leaf-office user it returns their own scope (does not widen access), but masks client errors and is inconsistent with the module's otherwise-strict 4xx validation. — `office-scope.ts:81-88`
- **[P2 · Baja] Forms `markCompleted` accepts a mismatched `[id]` path param** — `PATCH /api/beneficiaries/<bWrong>/forms/<asg>` mutates the assignment of `<bRight>`. **Corrected P1→P2 by verify** — only the global admin/super_admin can reach it (editor → 403), so no trust boundary is crossed today; it's the correctness/defense-in-depth facet of the IDOR P1 above. — `beneficiary-form.service.ts:220-233`
- **[P2 · Baja] `Case type` column offers a Sort control that is a silent no-op** — `caseType` is in `BENEFICIARY_FILTER_FIELDS` (filter works) but not `BENEFICIARY_SORT_FIELDS`, so its sort caret falls back to `createdAt`. (Same class as the Risk P1, narrower — filter works, only sort is dead.) — `beneficiary.repository.ts:24`

> **Healthy (verified, no finding):** top-level CRUD round-trip persists/changes/deletes correctly; every writable sub-resource rejects invalid payloads with strict **4xx field errors, no 500s, nothing silently persisted**; **57/57 endpoints 401 anonymously**; **33/33 mutations 403 without CSRF**; 14 sub-resource paths office-scope the parent via `assertBeneficiaryAccess`; named `officeId` NORTH(13)/SOUTH(12) **disjoint, 0 violations**; role-scope correct (editor read 403, viewer/auditor/super read all 25); keyset pagination + limit bounds (0/-1/99999/abc) all strict 400.

---

## 3. UX

### [P2 · Baja] UX · DataBrowser toolbar controls render untranslated English
- The list toolbar shows density (`Compact`/`Normal`/`Comfortable`) and view-mode (`Table`/`Cards`/`Kanban`) in English inside the otherwise-Spanish toolbar (`Filtrar`/`Columnas`/`Vistas`/`Exportar` are translated). App-shell `[TODO]` leaks also visible on the route (`[TODO] Search…`, `[TODO] Help & support`, `[TODO] Open AI assistant`) — owned by the layout shell, not this module. — DataBrowser shell strings.

---

## 4. UI

### P1 · Media

### [P1 · Media] UI/i18n · List table column headers are hardcoded English in the Spanish UI
- **What:** `/beneficiaries` in ES (`document.documentElement.lang === "es"`, chrome all Spanish: "Beneficiarios", "Exportar listado", "25 en total") renders all 13 column headers in English: `Name, Email, Username, Case code, Case type, Risk, Status, Gender, Grade, Birth date, Office, Tags, Created`. Status cells also render hardcoded `Active`. Page `<title>` is English too.
- **Root cause:** `_browser-schema.tsx` passes literal header strings (`textCol('firstName','Name')`, `catalogCol('riskLevelCt','Risk')`, …) — none go through `useTranslations()`. The detail-tab rail IS fully translated, proving the list grid is the regression.
- **Impact:** A primary module's main view is English for every non-English staff user — violates the project hard rule "All user-visible strings go through `useTranslations()`".
- **Fix:** Route every column header (and the StatusBadge/STATUS_OPTIONS labels) through `useTranslations()`/message keys.
- **Verification:** CONFIRMED (DOM `thead th` dump = the English list).
- **Where:** `apps/web/src/app/(dashboard)/beneficiaries/_browser-schema.tsx`

### [P1 · Media] UI/i18n · Add-beneficiary modal — every field label/placeholder/help is hardcoded English
- **What:** `/beneficiaries/new` in ES renders all ~23 field labels/sections in English (`First name*`, `Last name*`, `Email*`, `Gender`, `Grade level`, `Office*`, `Risk level`, …), placeholders (`e.g. Amara`, `name@example.org`, …) and the password help. The modal chrome/breadcrumb is translated; only the form body leaks. (The page title additionally renders `[TODO] Add beneficiary`.)
- **Root cause:** `beneficiary-form-schema.ts` `BENEFICIARY_FORM_FIELDS` hardcodes literal English `label/placeholder/help/option` strings; `FieldRow.tsx`/`Ga10Form` render `field.label`/`field.help` verbatim with no `useTranslations()`.
- **Impact:** The core add/edit beneficiary form is English regardless of locale — broad i18n failure on a primary CRUD surface; violates the documented rule.
- **Fix:** Make the form-field `label/placeholder/help/options` translation keys resolved through `useTranslations()` (or the forms-engine i18n path).
- **Verification:** CONFIRMED by both verifiers (DOM label dump in ES).
- **Where:** `apps/web/src/components/beneficiaries/beneficiary-form-schema.ts` (+ `FieldRow.tsx`)

### P2 · Baja (UI)

- **[P2 · Baja] Create-beneficiary CTA renders the literal `[TODO] Create beneficiary`** — `t('actions.create')` resolves to an untranslated `[TODO]` placeholder in the published `es` catalog (confirmed via `GET /api/i18n/catalog?lang=es`). **Verify split P1/P2** → P2 (button submits normally; cosmetic string leak). Part of the i18n theme. — es.json `beneficiaries.form.actions.create`
- **[P2 · Baja] Risk cells render raw lowercase codes (`low`/`medium`/`high`/`none`)** instead of localized labels — the `riskLevelCt` render override returns the raw code and ignores its `cat.labelOf('RISK_LEVEL', …)` resolver, while sibling catalog columns (Gender/Grade) localize correctly. — `_browser-schema.tsx`
- **[P2 · Baja] Status values render hardcoded English `Active`/`Inactive`** in the list, detail header badge, and kanban lane labels — inline `StatusBadge` + `STATUS_OPTIONS` use literal strings. — `_browser-schema.tsx`
- **[P2 · Baja] Beneficiary/user avatars CSP-blocked** on list + detail — MinIO presigned `http://localhost:9200/…` violates `img-src 'self' data: blob: https:` (console errors, broken images). Dev-scheme gap (prod MinIO is https). — CSP / seed avatar key.

---

## Bugs the individual tests MISSED — the headline value

All 5 P1 are `missedByTests`, and the breadth (total) run rated beneficiaries "healthy / P2 only". Depth found them because:

- **PII `/search` leak (P1)** — the unit specs cover the **list** service's column-stripping but **`/search` has no ACL test**; the leak only shows when you diff `/search` vs `/list` vs `/export` for a **read-only role**.
- **Forms-assignment IDOR (P1)** — no spec exercises a mutation with a **mismatched `[id]` path param** or a cross-office assignment; the specs hit the happy path with the owning beneficiary.
- **Hardcoded-English list/form (2× P1)** — there is no i18n/locale assertion on the rendered ES DOM; unit tests check logic, not that headers/labels are translated.
- **Risk column dead controls (P1)** — specs assert HTTP 200 / list logic, never that a **column the UI offers to filter/sort actually filters/sorts** (UI-capability vs backend-whitelist mismatch).

## What was NOT tested before — now exercised

- **The 30+ sub-resource endpoints** (contacts, donations, engagements, enrollments + nested notes/activities/events, measurements, alerts, case, forms-assignment lifecycle) — CRUD + validation + auth + office-scope, with DB read-back.
- **`/search`, `/bulk`, `/export`** as first-class surfaces — column-ACL, bulk validation/integrity, affected-count semantics.
- **IDOR/tenancy** — cross-office reads/mutations by id, mismatched path params, mint-token under a foreign beneficiary.
- **Rendered ES-locale DOM** of the list grid, the create modal, and all 14 detail tabs (i18n leakage, dead controls, raw catalog codes).

## Cross-cutting themes

- **`uuid()`-vs-`VarChar(50)` schema drift strikes again** — after office-assignment (fixed) and user role/office assignment (P1, total run), the **bulk** schema repeats it (`ids`/`officeId` typed `uuid()` while real ids are `seed-…`). A repo-wide audit of `z.string().uuid()` on id params is warranted.
- **UI offers controls the backend silently drops** — Risk (P1) and Case-type (P2) headers expose filter/sort the whitelist ignores; the same silent-drop also swallows malformed filters and flips sort direction. The pattern: the list-query layer **fails open with 200** instead of signalling. Consider returning 400 on a non-whitelisted filter/sort field.
- **Hardcoded English in static schemas** is a distinct i18n class from the `[TODO]` keys — the column/field strings never reach `useTranslations()` at all, so they can't be fixed by translating the message catalog.
- **Object-scope checks are inconsistent within one module** — most beneficiaries sub-resources call `assertBeneficiaryAccess`, but the three forms-assignment mutations don't; centralize the parent-scope assertion.

## Modules covered / NOT covered

- **Deep-audited:** beneficiaries — all 39 API endpoints across CRUD/validation, filters/sort/pagination/search/bulk/export, auth/anon/role-scope/IDOR, and the rendered ES UI (list + create modal + detail tabs).
- **Not in scope this run:** every other module (this was a per-module audit). The repo-wide gate P0 still applies to all.

## Not run / skipped

- `pnpm doctor:json` (Windows ESM crash), `pnpm knip:check` (not installed), DB drift (shadow-DB friction) — carried from the gate.
- One verifier (`verify:List table column headers #0`) died mid-response on a transient API connection drop; the second verifier confirmed the finding, so it stands.

## Recommended fix order

1. **PII `/search` ACL bypass** — apply `stripHiddenColumns` in `searchBeneficiariesService` (real PII leak to read-only roles, fix first).
2. **Forms-assignment office-scope + param check** — add `assertBeneficiaryAccess` + `beneficiaryId === params.id` to `markCompleted`/`deleteAssignment`/`mintAssignmentToken`.
3. **i18n: list headers + add-beneficiary form** through `useTranslations()` (two P1s, broad user-visible failure).
4. **Risk/Case-type column controls** — disable the dead controls or whitelist the fields; make the list-query layer 400 on non-whitelisted filter/sort.
5. **Data-integrity P2s** — enrollment notes-clobber, bulk status enum + affected-count + uuid schema.
6. Then the repo-wide gate (ioredis dedupe → typecheck P0) and the remaining i18n/CSP P2s.
