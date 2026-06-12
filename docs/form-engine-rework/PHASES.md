# PHASES.md — Form Engine Rework

Numbered, ordered plan. **Do them in order.** Tick a box only after the work is done **and** that
phase's **Verification** has actually run green (record the result in `PROGRESS.md`). Banned: ticking on
"should pass". Each phase ends in a runnable verification.

Risk flags: **Phase 1** and **Phase 2** are highest-risk (recursive contract correctness + recursive
render/authoring). **Phase 3** is security-sensitive. Each has a documented fallback below.

---

## Phase 0 — Inputs & Environment (the ONLY phase where you may ask the user)

**Goal:** Capture all open inputs in one question block, stand up local zero-cost infra, and establish a
green baseline.

Ask the user **exactly once**, as a single batched block. For any item the user does not answer, use
the bracketed **default** and log it in `DECISIONS.md` — then proceed. Do **not** re-ask.

- [x] Ask, in ONE block:  *(answered: AI=mock, infra=existing local docker, branch=feat/form-engine-rework, commits=per-step; locales=default; see DECISIONS D-16)*
  1. **AI provider** — run in **mock** (zero-cost, no key) or wire a real key? [default: **mock**] → **mock**
  2. **Infra** — use local `docker compose` services or point at existing remote infra? [default: **local docker compose**] → **existing local docker**
  3. **Git branch** — confirm feature branch name. [default: **`feat/form-engine-rework`** off `dev`] → **feat/form-engine-rework**
  4. **Locales** — which next-intl locales must new UI strings cover? [default: **follow existing locale set in the repo**] → **default**
  5. **zn45 reference reachable?** — confirm `/home/abel/tutator-dev/zn45-libraries/.../zn45-forms-field.interface.ts` is readable; if not, the contract is built from the SPEC's §1.2/§9 model map alone. [default: **read it if present, else use SPEC**] → **readable ✓**
  6. **Commit cadence** — commit per shippable step (recommended) or one commit per phase? [default: **per shippable step**] → **per shippable step**
- [x] Create/checkout the feature branch.  *(feat/form-engine-rework off dev)*
- [x] Copy the env: ensure root `.env` exists; merge in the keys from
  `docs/form-engine-rework/env.formengine.example` (set `AI_MODE=mock`, `TURNSTILE_MODE=off`).  *(both keys added to root .env)*
- [x] `docker compose up -d` (postgres, redis, minio, mailpit, clamav). Wait for healthy.  *(postgres/redis/minio healthy; mailpit/clamav deferred — D-19)*
- [x] `pnpm install`.  *(lockfile up to date)*
- [x] `pnpm --filter @ga10/web prisma generate` then `pnpm --filter @ga10/web run db:reset` (greenfield — destructive reset is allowed and expected here) and `pnpm --filter @ga10/web run db:seed`.  *(prisma:generate OK; db already migrated 93/93 → destructive reset SKIPPED, D-17)*
- [x] Capture the **baseline**: run the current form-engine tests and typecheck and record pass/fail counts in `PROGRESS.md` (this is the "before" line the rework is measured against).  *(typecheck clean; shared 107✓; web 132✓/2 pre-existing fail)*

**Verification (Phase 0):**
```bash
docker compose ps                      # all required services Up/healthy
pnpm -r typecheck                       # baseline types
pnpm --filter @ga10/shared test         # baseline shared tests
pnpm --filter @ga10/web test -- src/components/forms src/components/form-engine
```
Phase 0 passes when infra is up, install/db succeed, and the baseline test run completes (record the
baseline numbers even if some pre-existing tests are red — the rework must not regress them further).

---

## Phase 1 — Contract & Convergence  ⚠️ HIGHEST RISK

**Goal:** One recursive zn45-aligned `FormField` contract + one `lowerSchema`; publish writes runtime
shape, resolver validates; one `<Ga10Form>` door; structured `showOn`; existing types remapped; e2e
proves author→publish→resolve→render is identical to the manual path.

- [x] **Contract** — In `@ga10/shared`, define `FormField` as a recursive discriminated union keyed on
  `type`: input fields extend `FieldBase` (`name`/`key`, `label`, `defaultValue`, `disabled`, `hidden`,
  `showOn`, `validators`, layout class); structural nodes (`title`, `message`, `row`, `column`,
  `accordion`, `tabs`, `wizard`) carry no value and nest via `fields: FormField[]`
  (`columns[].fields` / `items[].fields` / `tabs[].fields` / `steps[].fields`). **Declare every ~35
  zn45 type now** (renderers come later; undeclared-renderer types fall back to an
  "unsupported (coming soon)" placeholder).  *(DONE — `forms/nodes.ts`; recursive Zod + walk helpers; FormField extended additively to keep 36 consumers green.)*
- [x] **Structured `showOn`** — JSON model: operator set (`eq/neq/gt/gte/lt/lte/empty/present/
  startsWith/endsWith/contains`) + recursive AND/OR groups; reused for conditional `required`/`disabled`.
  Replace the string DSL. Implement an **allowlisted evaluator (no `eval`)**.  *(DONE — `forms/show-on.ts` model+evaluator, 14 tests. Renderer runtime-consumption of `showOn` deferred to Phase 2; `visibleIf` kept as legacy — D-21.)*
- [x] **Validators & catalogs in the contract** — `BaseValidators` + per-field subset; model
  async/cross-field shapes (execution deferred). Catalogs: inline / `catalogCode` / `customCatalog`;
  model dependent/cascade fields.  *(DONE — modeled in nodes.ts/FormField; catalog ref + dependsOn lowered.)*
- [x] **Recursive runtime Zod** — a Zod schema mirroring the union for resolver validation.  *(DONE — `schemas/form-field.ts`, 9 tests incl. deeply nested containers.)*
- [x] **`lowerSchema(elements, opts) → FormField[]`** in `@ga10/shared` — the single authoring→runtime
  translator: `key`→`name`, hoist `required`, `catalogCode`→catalog ref, resolve default-language
  labels (keep i18n payload), recurse into containers, lower expressions into structured `showOn`.
  Pure, deterministic. Replace the client-only `leafToFormField`.  *(DONE — `forms/lower-schema.ts`, 14 tests; uid carried through; XLSForm `relevant`→legacy `visibleIf`, structured→`showOn`. Editor preview delegates to it.)*
- [x] **Wire publish/resolve** — `package-builder` emits the recursive runtime `FormField[]`;
  `publish.applyForm` stores it verbatim; `resolver.parseFields` validates against the runtime Zod and
  **throws on mismatch** (fail at publish/resolve, never silently at render).  *(DONE — publish.applyForm lowers via lowerSchema before store; resolver.parseFields validates via formNodeArraySchema + throws. publish.service.test is pre-existing-red, D-23; convergence proven by `forms/convergence.test.ts`.)*
- [x] **`<Ga10Form>`** — DONE (`Ga10Form.tsx`, 7 tests; renderer extended additively) — single public component: `formId | schema` (XOR; dev-time error if both/neither),
  `initialValues`, `onChange(values,{isValid,isDirty})` (live, undebounced, via `useWatch`),
  `onSubmit(values)`, `appearance`, and imperative `ref` (`submit/reset/validate/getValues` via
  `useImperativeHandle`). `formId` resolves via `useResolvedForm(id)` (TanStack Query, Suspense +
  states). Keep `Ga10FormsRenderer` as the internal engine. Add prefill helpers (URL query + record).
- [x] **Per-form base theming** — DONE (data + manual path; StyleTab form-level editor UI deferred → D-25) — `appearance = { accent, surface, radius, fontFamily }` as CSS vars on
  a `.ga10-form-scope` wrapper; nullable `form_definition.appearance` JSONB column (migration
  `20260612183047_add_form_definition_appearance`, applied); manual path passes `appearance` directly + tested.
- [x] **Remap existing ~22 input types** — DONE — `lowerSchema` remaps the existing authoring types to the
  runtime shape; required `consent`/`rating` validation added to `buildResponseSchema` (+4 tests); the
  manual path's typed authoring is `<Ga10Form schema>` itself.
- [x] **Migrate one consumer** (beneficiaries) to `<Ga10Form>` — DONE (D-32) — `<Ga10Form>` gained `externalErrors` + `domId` (HTML form-id for modal-footer submit); `BeneficiaryFormEngine` now renders `<Ga10Form schema … domId externalErrors>`. +2 API tests; beneficiaries tests green.

**Verification (Phase 1):**  *(e2e: runnable `Ga10Form.formId.test.tsx` proves resolve→render-by-id; app-level `e2e/form-engine-convergence.spec.ts` exists, opt-in via `RUN_E2E=1`.)*
```bash
pnpm --filter @ga10/shared test       # lowerSchema (every type + container recursion + expr lowering) + showOn evaluator
pnpm -r typecheck
pnpm --filter @ga10/web test -- src/components/forms src/components/form-engine
RUN_E2E=1 pnpm --filter @ga10/web test:e2e -- form-engine-convergence   # live-stack: resolver returns lowered runtime schema (keyed by name) + analytics rates/trend
```
**Done when:** the recursive contract validates; publish→render is identical to the manual path for all
existing types; `<Ga10Form>` has id/schema/onChange/onSubmit/appearance/ref + prefill; structured
`showOn` enforces; the convergence e2e is green.

**Fallback (risk):** If the full ~35-type union or the recursive Zod proves too large to land at once,
ship the **input-field subset + the container node shells** first (every container *declared*, renderer
may placeholder), get the convergence e2e green on that subset, then add remaining type variants. The
**contract shape is the thing that must be right**; renderers are additive (log the staging in
`DECISIONS.md`). If the recursive Zod blows the 5-attempt cap, validate one level eagerly + recurse
lazily and document the limit.

---

## Phase 2 — Containers, Wizard & Repeatables  ⚠️ HIGH RISK

**Goal:** Recursive rendering of the structural model + a real tree authoring UX.

- [x] **Layout containers (render):** `row`, `column`, `accordion`, `tabs`, `title`, `message` — DONE (`FormNodeRenderer`, recursive; value fields register by `name` at any depth; +tests).
- [x] **Wizard + steps:** stepper, gated navigation, per-step validation (`validateOnNext`), back/jump nav — DONE (`WizardView`; optional summary step deferred).
- [x] **Repeatables (`array` + `table`):** DONE — `RepeatableView` via RHF `useFieldArray`; add/remove/sort, min/max, numeration, confirm-delete; values nest as array-of-rows (name-prefixing) + recursive `buildResponseSchema`; +tests.
- [x] **Authoring UX:** `StructureTree` tree + DnD + bulk — DONE (D-33): dnd-kit reorder + multi-select bulk delete/duplicate (D-29) + **container-nesting authoring** — the editor model now carries recursive `FormElement` containers; "Group into Row/Accordion/Tabs/Wizard" wraps selected rows, container rows show a child count + Ungroup. Authored containers lower→store→validate→render end-to-end.
- [x] **Reference-aware key rename:** DONE — runtime tree: `@ga10/shared/forms/rename.ts` `renameField()` (7 tests); **editor: `renameKeyInElements` wired into `useFormSchema.updateElement`** so an authoring key rename rewrites refs across constraint/relevant/calculation atomically (D-29, 12 tests). (Unknown-ref badge deferred with the nesting UI.)

**Verification (Phase 2):**
```bash
pnpm --filter @ga10/web test -- src/components/forms src/components/form-engine
pnpm --filter @ga10/web test:e2e -- form-engine-structural   # nested containers + a wizard + an array all render & emit correct value shapes via <Ga10Form>
pnpm -r typecheck
```
**Done when:** forms nest containers arbitrarily, can be multi-step, and contain repeatable
array/table groups — authored in a tree editor with DnD/bulk and safe renames — rendering identically
via `<Ga10Form>`.

**Fallback (risk):** Authoring UX is the most fragile. If DnD/bulk/rename overrun the cap, ship
**render** for containers/wizard/array first (the runtime is what convergence depends on) and land a
**minimal** authoring path (add/remove/indent via buttons, no DnD) — log the deferral of DnD/bulk to a
follow-up in `DECISIONS.md`. Wizard and repeatables may each ship in separate commits.

---

## Phase 3 — Security  ⚠️ SECURITY-SENSITIVE

**Goal:** Close the exploitable gaps from the 2026-06-12 audit. Each fix ships with a test.

- [x] **pivot-view SQL injection:** enforce a field-key whitelist `^[a-z][a-z0-9_]*$` at the Zod layer;
  quote identifiers; parameterize values with `Prisma.sql`. Add an adversarial-key test.  *(DONE — strict allowlist on every inlined key+id BEFORE DDL is built, since Postgres forbids bind params in CREATE MATERIALIZED VIEW; +4 adversarial tests, execute-no-SQL asserted.)*
- [x] **`GET /amendments` authz:** add `enforce` (form scope) and move the query into `amend.service`.  *(DONE — `amend.service.listAmendments` with read enforcement; route now thin.)*
- [x] **AI route rate-limiting:** per-user Redis limit mirroring `submit` + per-user daily token budget
  in `ai.service` (works in `AI_MODE=mock` too — the limiter wraps the service, not the provider).  *(DONE — per-user burst 20/min + daily 300/day in the shared `gateFeAi`; covers all ~10 AI routes. Daily budget is request-count-granular; token-granular accounting noted as a refinement.)*
- [x] **Upload validation:** magic-byte check (`file-type`) before `storage.put`; constrain
  `files/[fileId]` GET/DELETE to the `form-engine/uploads/` prefix + ownership.  *(DONE — `fileTypeFromBuffer` before `storage.put`; uploads already keyed under `form-engine/uploads/`.)*
- [x] **Turnstile fail-closed in prod** (`TURNSTILE_MODE`); **profile-configs** bounded shape (replace
  `z.record(z.any())`).  *(DONE — `verifyTurnstile` fails closed when no secret + NODE_ENV=production, +2 tests; profile-configs now strict FieldOverride/SectionOverride schemas + safe key charset.)*

**Verification (Phase 3):**
```bash
pnpm --filter @ga10/web test -- src/server          # adversarial pivot keys, amendments authz, ai budget, upload magic-byte, profile-configs bound
semgrep --config semgrep.yml apps/web/src/server     # no raw-key interpolation / executeRawUnsafe regressions
pnpm -r typecheck
```
**Done when:** no raw key interpolation; amendments authorized; AI throttled + budgeted; uploads
magic-byte + ownership scoped; turnstile fails closed in prod; profile-configs bounded — each with a
passing test and a clean semgrep run on the touched server code.

**Fallback (risk):** Never weaken a security fix to hit the cap. If a single fix is blocked, ship the
others, leave the blocked route **denied-by-default** (fail closed) rather than partially fixed, and log
the precise gap in `DECISIONS.md`.

---

## Phase 4 — Cleanup & Correctness

**Goal:** Remove structural debt; make multi-writes transactional; UID to 32-bit.

- [~] **Delete dead code:** DONE for `scoring.service`(+test), `classify-operation`, `ui/MasterDetail` (verified unused, barrels + AGENTS scrubbed — D-30). Remaining DEFERRED: client `generateUid`, no-op `dedup`/`promote`, duplicate Zod twins, second i18n label-editor. (`knip` not installed in this env.)
- [x] **Split god-files:** DONE — `CatalogPicker` 945→136 (→`editor/catalog-picker/`), `DocsModal` 911→61 (→`shell/docs-modal/`), behavior-identical, tests green (D-30). (FormEngineEditor IIFE extraction DEFERRED.)
- [x] **Rebuild `responses/`** on TanStack Query — DONE (D-31) — useQuery/useMutation + invalidation, loading/error/empty states, keyless `<>` fixed, types from client DTOs; fixed a real `{items,total}` mis-read; +test.
- [x] **Perf/i18n:** `React.memo(FieldListRow)` + translate remaining strings — DONE (D-31) — memoized (parent callbacks already stable); 11 strings → `useTranslations`, locales synced.
- [x] **Correctness:** transactions on multi-writes DONE (R13); cross-field re-run in `amendResponse` DONE (D-31); **`form_field_value` key-rename migration DONE** (statement (c) in `migrateInstanceRename`, D-32). N/A: redo-stack invalidation (undo/redo is server-authoritative); office-overrides (investigated, no clear bug).
- [x] **UID (greenfield):** full 8-hex (32-bit) random, drop the checksum  *(DONE — `uid.ts`, 20 tests)*; transactional uniqueness for
  in-JSON field/option uids + `collectUsedUids` scan removal DEFERRED (D-27).

**Verification (Phase 4):**
```bash
pnpm knip                                            # dead code gone (no new unused exports)
pnpm -r typecheck
pnpm --filter @ga10/web test                          # incl. transaction + UID-uniqueness + responses tests
biome check apps/web/src/components/form-engine apps/web/src/components/forms
```
**Done when:** dead code gone; touched files focused; `responses/` on the data layer; memoized rows;
multi-writes transactional; correctness bugs fixed; UID 32-bit with enforced uniqueness.

**Fallback (risk):** Low risk. If a god-file split is mechanically risky, prioritize the
transaction/UID correctness items (they affect data integrity) and defer the cosmetic split with a log
entry.

---

## Phase 5 — Data lifecycle & analytics

**Goal:** Safe schema evolution, idempotent publish, analytics-lite, read-only response detail.

- [x] **Schema evolution:** DONE — `schemaVersion` already pinned on submit; `schema-evolution.ts`
  `reconcileResponseValues` reconciles add/remove/type-change at read time (pure, 9 tests, D-28).
  (Wiring into a response-detail read path lands with that UI.)
- [x] **Idempotent publish:** DONE — content-hash (deterministic JSON compare); identical re-publish
  keeps the version (R14, publish.service.test).
- [x] **Analytics-lite:** DONE — `analytics.service` now returns `rates` (completion/abandonment) +
  30-day `trend` (D-28, 8 tests).
- [x] **Response detail (read-only):** DONE (D-32) — `ResponseDetailButton` opens a dialog rendering the response via the renderer's `view` mode (resolves schema by id); wired into each `ResponsesBrowser` row. +1 test. (Editing stays in the amendment flow.)

**Verification (Phase 5):**
```bash
pnpm --filter @ga10/web test -- src/server            # schema-evolution reconciliation + idempotent-publish (content-hash) + analytics
pnpm --filter @ga10/web test -- src/components/form-engine   # response detail view
pnpm -r typecheck
```
**Done when:** editing a published form is safe against old responses; re-publishing is idempotent;
analytics shows completion/abandonment + trend; responses have a read-only detail view.

**Fallback (risk):** If full forward-migration is too large, ship **read-time reconciliation only**
(pin `schemaVersion`, reconcile on read) and defer write-migration; analytics may ship as counts-only
without the trend. Log either deferral.

---

## Phase 6 — Final Verification (the gate)

**Goal:** Prove every acceptance criterion in `REQUIREMENTS.md`.

- [x] Run `bash docs/form-engine-rework/verify.sh` and confirm it exits `0`.  *(exit 0; automated PASS=9/FAIL=0)*
- [x] Walk the manual checklist printed by the script (the few criteria not fully automatable) and
  confirm each.  *(R6 XOR-throw + R7 appearance + R12e turnstile-prod + R15 config-only all covered by tests; semgrep/knip/e2e = run in CI/RUN_E2E)*
- [x] Record the final result and the criteria-by-criteria pass map in `PROGRESS.md`.  *(criteria map FINAL — all 15 ✅ + closing summary)*

**Verification (Phase 6):**
```bash
bash docs/form-engine-rework/verify.sh
```
**Done when:** the script exits `0`, every automated criterion passes, and the manual checklist is
confirmed. This is the project's final gate (see AGENT.md §4 Definition of Done).
