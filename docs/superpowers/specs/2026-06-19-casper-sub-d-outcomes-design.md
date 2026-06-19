# Casper → gallium · Sub-project D: Outcome measurement domain

**Date:** 2026-06-19
**Branch:** `feat/casper-review`
**Predecessors:** A+B (case UX) + C (forms approval) done. Roadmap: memory `legacy-casper-migration-decisions` (D = `indicator`/`measurement_scale`/`scale_option`/`indicator_field_binding`/`measurement` + extraction hook on form-approval + risk level). Legacy recon: `casper-zn45/backend` (`measurement-extraction.ts`, `seed-casper-pathways-catalog.cjs`).

## Context
Legacy Casper has an outcome-measurement domain that gallium lacks entirely. Outcome **indicators** (e.g. `family_housing`, `overall_case_risk`) are measured on a **scale** (e.g. `PROF_1_5`, `RISK_LEVEL`). A **field binding** maps a form field → an indicator + the scale used in that form. When a form is finalized (in gallium = **approved**, sub-project C), an **extraction hook** reads the bound field values and writes append-only **measurement** rows (per beneficiary, per indicator, timestamped). Current risk = the latest `overall_case_risk` measurement. This sub-project ports the BEHAVIOR natively (real Prisma FKs, gallium conventions), not the legacy code.

## Convention
Functional parity, native gallium. Reuse: C's approval hook points (`submitForm` auto-approve branch + `approveForm`), `form_response.values`, the catalog model (for `RISK_LEVEL`), `/admin/pathways` as the admin-CRUD reference, `resolveOfficeScope`/`assertBeneficiaryAccess`/`enforce`, the beneficiary detail tabs. gallium style: `updatedAt Float` (epoch seconds via `nowEpoch()`), `softDelete Boolean`, snake_case `@map`, real FK relations, services→repos→zod→routes layering, i18n en+es (`[TODO]` for ar/de/fr/it/pt).

## Scope (sub-project D)
**Includes:**

### 1. Schema (5 new models + risk field)
All with `id` (uuid VarChar(50)), `createdAt DateTime?`, `updatedAt Float`, `softDelete Boolean @default(false)`; snake_case `@map`.
- **`measurement_scale`** — `code String @unique @db.VarChar(40)`, `name String`, `nameTranslations Json?`, `kind String @db.VarChar(20)` (`ordinal`|`categorical`|`count`; only `ordinal` pooled in numeric analytics). Relations: `options scale_option[]`, `indicators indicator[]`, `bindings indicator_field_binding[]`, `measurements measurement[]`.
- **`scale_option`** — `scaleId` FK→measurement_scale (Cascade), `code String @db.VarChar(40)`, `label String`, `labelTranslations Json?`, `rank Float?` (numeric rank; null when N/A), `isNA Boolean @default(false)`, `sortOrder Int`. `@@unique([scaleId, code])`, `@@index([scaleId])`.
- **`indicator`** — `code String @unique @db.VarChar(80)`, `name String`, `nameTranslations Json?`, `domain String? @db.VarChar(80)`, `scaleId` FK→measurement_scale (default scale), `status Boolean @default(true)`. Relations: `scale`, `bindings`, `measurements`.
- **`indicator_field_binding`** — `formDefinitionId` FK→form_definition (Cascade), `fieldName String @db.VarChar(120)` (= `FormField.name`), `indicatorId` FK→indicator, `scaleId` FK→measurement_scale (instrument used in THIS form; may differ from indicator's default), `valueMap Json?` (optional `{rawValue: scaleOptionCode}` remap). `@@unique([formDefinitionId, fieldName])`, `@@index([indicatorId])`, `@@index([formDefinitionId])`.
- **`measurement`** (append-only fact table, rebuildable) — `indicatorId` FK, `beneficiaryId` FK→beneficiary (Cascade), `officeId String? @db.VarChar(50)` (denormalized from beneficiary at extraction), `scaleId` FK, `valueNum Float?` (option rank; null if N/A/non-ordinal), `valueCode String? @db.VarChar(40)` (raw option code), `measuredOn DateTime` (time-series key = response completedAt/submittedAt), `sourceResponseId String? @db.VarChar(50)`, `sourceAssignmentId String? @db.VarChar(50)`, `sourceFieldName String @db.VarChar(120)`, `sourceFormDefinitionId String? @db.VarChar(100)`. Indexes: `indicatorId`, `beneficiaryId`, `officeId`, `sourceResponseId`, `@@index([beneficiaryId, indicatorId])`.
- **Risk on beneficiary**: add `riskLevelCt String? @map("risk_level_ct") @db.VarChar(50)` + `@@index([riskLevelCt])`. New `RISK_LEVEL` catalog (none/low/medium/high/critical). `riskLevelCt` = denormalized **current** risk: manually editable AND auto-synced by the extraction hook to the latest `overall_case_risk` measurement's `valueCode`.

### 2. Seed (idempotent)
- **Scales + options** (legacy parity): `PROF_1_5` (1–5 + na, ordinal), `LIKERT_1_5` (1–5 + na, ordinal), `RISK_LEVEL` (none=0/low=1/medium=2/high=3/critical=4, ordinal), `GOAL_STATUS` (categorical), `CHANGE_RATING` (categorical, incl deterioration=-1). (`REACH_COUNT` optional/skip.)
- **Indicators** — a representative curated set (NOT all 55): `overall_case_risk` (RISK_LEVEL, domain safety_risk) + a few PROF_1_5 (e.g. `family_housing`, `family_safety`, `parent_change_motivation`) + a few LIKERT_1_5 (`parental_confidence`, `satisfaction_usefulness`, `knowledge_skills_gained`).
- **`RISK_LEVEL` catalog** in `seed-beneficiary.ts` + bind the demo flow: add measurement fields to the seeded **Feedback survey** (or a new demo "Outcome review" form) and seed `indicator_field_binding` rows so the approval→extraction flow is testable end-to-end (e.g. bind `overall_rating` → `satisfaction_usefulness` on LIKERT_1_5, and add a `risk` select field bound to `overall_case_risk` on RISK_LEVEL).
- **Casbin** `outcome:*` (admin full, all roles read; `measurement` has no direct write API — written only by the hook).

### 3. Backend
- **Extraction service** `outcome-extraction.service.ts`: `extractMeasurementsForAssignment(ctx, assignmentId)` — load assignment (beneficiaryId, formDefinitionId, beneficiary.officeId) → latest `form_response` (recordModel `beneficiary_form_assignment`) values + measuredOn → bindings for the formDefinition → scale-option index → compute rows (raw→valueMap→valueCode→valueNum via option rank) → `$transaction`: `deleteMany({ sourceResponseId })` then `createMany(rows)` (idempotent) → if any row is `overall_case_risk`, update `beneficiary.riskLevelCt` to its `valueCode`. Returns `{ inserted }`. **NON-FATAL**: wrap caller in try/catch + `ctx.logger.warn` — extraction failure must never break a form save.
- **Hook wiring**: call the extraction after the `$transaction` resolves in BOTH (a) `submitForm` auto-approve branch (`approvalRequired=false` → formStatus 'approved') and (b) `approveForm`. Extend `approveForm`'s assignment select to include `beneficiaryId` + `formDefinitionId`.
- **Outcome read/analytics service** `outcome.service.ts` + `outcome.repository.ts`: `listMeasurementsForBeneficiary(ctx, beneficiaryId, {indicatorId?})` (office/access-guarded via assertBeneficiaryAccess read); `indicatorTrendForBeneficiary` (group by indicator+scale, ordered by measuredOn → series + initial/latest/delta); `summaryForBeneficiary` (per indicator: latest valueCode + date + count). CRUD services for `indicator`, `measurement_scale` (+ options read), `indicator_field_binding` mirroring `pathway.service.ts` (enforce `outcome:*`).
- **Endpoints**: `/api/admin/indicators` (+ `[id]`), `/api/admin/measurement-scales` (+ `[id]` w/ options), `/api/admin/indicator-bindings` (+ `[id]`; list by `?formDefinitionId=`), `/api/beneficiaries/[id]/measurements` (GET; `?indicatorId=`). Zod for each. Client helpers.
- **Tests** (vitest): extraction (binding match → measurement rows; valueMap remap; isNA→valueNum null; idempotent re-run; overall_case_risk→riskLevelCt sync; no bindings→noop; non-fatal on error), trend/summary calc, CRUD enforce gating.

### 4. UI
- **Admin `/admin/indicators`** (mirror `/admin/pathways`): list + create/edit (code, name, domain, default scale). Detail manages its **field bindings** (bind a form field → indicator + scale + optional valueMap). **Admin `/admin/measurement-scales`**: list + detail showing options (read for v1; option editing = follow-up). Operations/Administration nav entries. i18n.
- **Beneficiary `Outcomes` tab** (new tab in `beneficiaries/[id]`): indicator dropdown → trend line chart (one line per scale) + summary table (indicator | latest value | date | count); a **current risk** badge (from `riskLevelCt`). Reuse the tab pattern + a PrimeReact chart.
- **Risk level on header + list**: show `riskLevelCt` badge on `BeneficiaryDetailHeader` + a Risk column in the list; make it editable in the beneficiary form (select bound to `RISK_LEVEL` catalog).

**Out of scope (→ sub-project E):** org-wide outcome dashboards/reports (avg improvement KPI, change-by-indicator bar, risk-distribution donut, risk-trend line, risk-by-office). D provides the per-beneficiary view + the repository analytics functions E can reuse; E wires the widgets. Also deferred: scale-option admin editing, the full 55-indicator catalog, group/webinar pathways, `idleDays` (not in legacy), `form_field_value`-based extraction (perf optimization; v1 reads `values` JSON).

## Extraction rule (the core)
On form approval: `valueCode = String(valueMap[raw] ?? raw)`; look up the scale option by `(scaleId, valueCode)`; `valueNum = (!isNA && rank != null) ? rank : null`; `measuredOn = response.completedAt ?? response.submittedAt ?? now`; denormalize `officeId` from beneficiary; idempotent per `sourceResponseId`. Never pool measurements across different `scaleId`. `overall_case_risk` row → also write `beneficiary.riskLevelCt`.

## Plan
Detailed in `docs/superpowers/plans/2026-06-19-casper-sub-d-outcomes.md`. 5 tasks (schema+seed → backend services+extraction+hook+tests → admin UI → beneficiary Outcomes tab + risk on header/list → Playwright verification). Restart `next dev` after the migration (memory `dev-server-restart-after-migration`).

## Risks / decisions
- `measurement` is a rebuildable read-model keyed by `sourceResponseId` (idempotent delete+insert) — re-approving/editing a form re-extracts cleanly.
- Extraction is **non-fatal** (try/catch + warn) so an outcome bug can never block a caseworker's form save.
- `riskLevelCt` is both manually editable and hook-synced; the hook wins on approval of an `overall_case_risk`-bound form (last-write reflects latest measurement). Acceptable: manual edits between approvals persist.
- Binding references `FormField.name` (stable enough for seeded forms; `uid`-based rebind = follow-up if fields get renamed).
- v1 reads `form_response.values` JSON (simple, correct); `form_field_value` GIN table is a perf follow-up.
- Native FKs (not legacy soft-refs) — cleaner cascades; `measurement` rows cascade-delete with the beneficiary.
