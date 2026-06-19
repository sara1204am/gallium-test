# Casper Sub-project D — Outcome measurement domain Implementation Plan

> REQUIRED SUB-SKILL: superpowers:subagent-driven-development. Steps use `- [ ]`.

**Goal:** Native outcome-measurement domain — indicators measured on scales, bound to form fields, extracted into append-only measurements when a form is approved (sub-project C), plus per-beneficiary outcome views and case risk level.

**Spec:** `docs/superpowers/specs/2026-06-19-casper-sub-d-outcomes-design.md`. **Branch:** feat/casper-review. **Stack:** Next.js, Prisma, Zod, Vitest, next-intl, PrimeReact. **Restart `next dev` after Task 1's migration** (memory `dev-server-restart-after-migration`). Login admin@ga10.com/sample (full beneficiary read+write), :3650. gallium conventions: `updatedAt Float` (`nowEpoch()`), `softDelete`, snake_case `@map`, real FK relations, services→repos→zod→routes.

---

### Task 1: Schema + seed (the outcome model)
**Files:** `apps/web/prisma/schema.prisma`; generated migration `casper_sub_d_outcomes`; `apps/web/prisma/seed.ts` (+ a new `seed-outcomes.ts` if cleaner) ; `apps/web/prisma/seed-beneficiary.ts` (RISK_LEVEL catalog); Casbin in `seed.ts`.
- [ ] Add 5 models per spec §1 (`measurement_scale`, `scale_option`, `indicator`, `indicator_field_binding`, `measurement`) with real FK relations + the listed `@@unique`/`@@index`. Add `beneficiary.riskLevelCt String? @map("risk_level_ct") @db.VarChar(50)` + `@@index([riskLevelCt], map: "beneficiary_risk_level_ct_idx")` and the back-relation `measurements measurement[]` on `beneficiary`, plus the back-relation `bindings indicator_field_binding[]` on `form_definition`.
- [ ] `pnpm --filter @ga10/web exec dotenv -e ../../.env -- prisma migrate dev --name casper_sub_d_outcomes`; review SQL = only ADD COLUMN/CREATE TABLE/INDEX/FK (no DROP — if it tries to drop the trgm GIN indexes, STOP: they're now in schema, a drop means a schema regression — investigate). If migrate reports drift/reset → BLOCKED, report, don't reset.
- [ ] Seed scales+options (PROF_1_5, LIKERT_1_5, RISK_LEVEL, GOAL_STATUS, CHANGE_RATING) idempotent (upsert by code / `scaleId_code`). Seed curated indicators incl `overall_case_risk`(RISK_LEVEL), `satisfaction_usefulness`/`parental_confidence`/`knowledge_skills_gained`(LIKERT_1_5), `family_housing`/`family_safety`/`parent_change_motivation`(PROF_1_5).
- [ ] RISK_LEVEL catalog in `seed-beneficiary.ts` (items none/low/medium/high/critical, en+es).
- [ ] Demo binding: add a `risk` select field (RISK_LEVEL option codes) to the seeded **Feedback survey** form_definition fields, and seed `indicator_field_binding` rows: `overall_rating`→`satisfaction_usefulness`(LIKERT_1_5) and the new `risk` field→`overall_case_risk`(RISK_LEVEL). (overall_rating options are '1'..'5' = LIKERT_1_5 option codes — direct match, no valueMap.)
- [ ] Casbin `outcome:*` in `seed.ts` CASBIN_POLICIES (admin admin/write/read, editor/viewer read). Run seed; smoke-verify columns + a seeded scale/indicator/binding exist.
- [ ] Commit `feat(casper-d): schema + seed for outcome measurement (scales/options/indicators/bindings/measurement + RISK_LEVEL + riskLevelCt)`. **Then restart the dev server.**

### Task 2: Backend — extraction hook + outcome services + tests (TDD)
**Files:** create `src/server/services/outcome-extraction.service.ts`, `src/server/services/outcome.service.ts`, `src/server/repositories/outcome.repository.ts`; edit `src/server/services/beneficiary-form.service.ts` (wire hook); `src/server/http/schemas/outcome.ts`; routes under `src/app/api/admin/{indicators,measurement-scales,indicator-bindings}/...` + `src/app/api/beneficiaries/[id]/measurements/route.ts`; client `src/lib/api/*`; tests.
- [ ] `extractMeasurementsForAssignment(ctx, assignmentId)` per spec "Extraction rule": load assignment→{beneficiaryId, formDefinitionId, beneficiary.officeId}; latest form_response (recordModel `beneficiary_form_assignment`, recordId assignmentId) → values + measuredOn; bindings for formDefinitionId; scale-option index for the bindings' scales; per binding compute `{indicatorId, scaleId, valueCode, valueNum, officeId, measuredOn, sourceResponseId, sourceAssignmentId, sourceFieldName, sourceFormDefinitionId}` (skip empty raw; apply `valueMap`); `$transaction`: deleteMany `{ sourceResponseId }` then createMany; if any row's indicator.code==='overall_case_risk' update `beneficiary.riskLevelCt = valueCode`. Returns `{inserted}`.
- [ ] Wire the hook NON-FATALLY (try/catch + `ctx.logger.warn`) after the `$transaction` in `submitForm` (only the `!approvalRequired` auto-approve branch) and in `approveForm`. Extend `approveForm`'s assignment `select` to include `beneficiaryId`+`formDefinitionId`.
- [ ] `outcome.repository.ts` + `outcome.service.ts`: `listMeasurementsForBeneficiary(ctx, beneficiaryId, {indicatorId?})` (assertBeneficiaryAccess read), `indicatorTrendForBeneficiary` (group by indicator+scale, sort measuredOn → `{indicatorId, scaleId, points:[{measuredOn,valueNum,valueCode}], initial, latest, delta}`), `summaryForBeneficiary` (per indicator latest valueCode+date+count). CRUD for indicator/measurement_scale(+options read)/indicator_field_binding mirroring `pathway.service.ts` (`enforce(roles,'outcome:*','read|write')`). NO direct measurement write API.
- [ ] Zod schemas; routes (withAuth, mirror `/api/admin/pathways`): indicators CRUD, measurement-scales (list+get w/ options), indicator-bindings CRUD (+ `?formDefinitionId=` list), `GET /api/beneficiaries/[id]/measurements?indicatorId=`. Client helpers (no `any`).
- [ ] Tests (vitest, mock prisma/acl/office-scope/beneficiary-access): extraction (match→rows; valueMap; isNA→null valueNum; idempotent; overall_case_risk→riskLevelCt; no-bindings noop), submitForm/approveForm call the hook (and a hook throw does NOT throw out of submit/approve), trend/summary calc, CRUD enforce gating.
- [ ] typecheck 0; `vitest run src/server` green (ignore pre-existing unrelated reds, note them). Commit `feat(casper-d): outcome extraction hook + services/endpoints + tests`.

### Task 3: Admin UI — indicators + scales + bindings
**Files:** `src/app/(dashboard)/admin/indicators/` (list + `[id]` detail with bindings manager), `src/app/(dashboard)/admin/measurement-scales/` (list + `[id]` options view); `src/components/AppShell/nav-config.ts`; client api; messages.
- [ ] `/admin/indicators` mirror `/admin/pathways`: list (code, name, domain, scale) + create/edit modal (code immutable-on-edit, name, domain, default scaleId select). Detail page manages field bindings: list bindings, add binding (pick a form_definition → field name + indicator + scale + optional valueMap), delete binding.
- [ ] `/admin/measurement-scales`: list (code, name, kind) + detail showing options (code/label/rank/isNA/sortOrder) read-only for v1.
- [ ] Nav: Administration → "Indicators" (`pi pi-chart-line`, `items.indicators`) + "Measurement scales" (`pi pi-sliders-v`, `items.measurementScales`). i18n en+es (+`[TODO]`).
- [ ] typecheck 0. Commit `feat(casper-d): admin indicators + measurement-scales + bindings UI + nav`.

### Task 4: Beneficiary Outcomes tab + risk level
**Files:** `src/app/(dashboard)/beneficiaries/[id]/page.tsx` (add tab) + `tabs/OutcomesTab.tsx`; `BeneficiaryDetailHeader` (risk badge); the beneficiary list (Risk column) + the beneficiary form (riskLevelCt select); client api; messages.
- [ ] `OutcomesTab`: indicator dropdown (from the beneficiary's measurements) → PrimeReact line chart (one series per scale, x=measuredOn, y=valueNum) + summary table (indicator | latest value (valueCode label) | date | count). Empty state. Current-risk badge from `riskLevelCt`.
- [ ] Header: render a `riskLevelCt` badge (color by level) in `BeneficiaryDetailHeader`. List: add a Risk column (caseStatus-style). Beneficiary Form-Engine: add `riskLevelCt` select bound to `RISK_LEVEL` catalog (mirror genderCt/caseType wiring) so it's manually editable; thread through create/update zod+service+repo+client types + DEFAULT_SELECT.
- [ ] i18n en+es (+`[TODO]`): tab title, chart/table headers, risk levels (reuse catalog labels where possible), empty state.
- [ ] typecheck 0. Commit `feat(casper-d): beneficiary Outcomes tab + case risk level (header/list/form)`.

### Task 5: Verification gate (Playwright)
- [ ] typecheck 0 + all D unit tests pass + `vitest run src/server` green.
- [ ] Playwright (login admin@ga10.com/sample, :3650; restart server first): (a) `/admin/indicators` lists seeded indicators; bind a field if not seeded. (b) On a beneficiary, assign the demo Feedback survey, fill the `overall_rating` + `risk` fields, submit/approve (sub-project C). (c) Confirm via DB + UI that `measurement` rows were extracted (satisfaction_usefulness + overall_case_risk) and the **Outcomes tab** shows the trend point + summary. (d) Confirm `beneficiary.riskLevelCt` synced to the chosen risk and shows on the header/list. (e) Re-approve/edit → idempotent (no duplicate measurement). Capture screenshots. Clean up test data.

## Self-review notes
- Spec coverage: schema+seed (T1), extraction hook+services+tests (T2), admin UI (T3), beneficiary tab + risk (T4), verify (T5).
- Risks: (a) hook must be non-fatal — assert in tests that a thrown extraction does not break submit/approve; (b) idempotency keyed on `sourceResponseId` — re-approve must not duplicate; (c) `overall_rating` option codes ('1'..'5') must match LIKERT_1_5 option codes for a no-valueMap binding — verify in seed; (d) only pool analytics within a `scaleId`; (e) restart dev server after T1 (stale Prisma client).
- Deferred to E: org-wide outcome dashboards/reports + 11 reports. D exposes `outcome.repository.ts` analytics fns for E to reuse.
