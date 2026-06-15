# DECISIONS.md — Form Engine Rework

Every choice made **without asking the user** gets an entry: **decision · reason · how to reverse.**
Seeded below with the choices already locked during the 2026-06-12 brainstorming/spec, plus the
defaults this kit assumes. Append new entries as you go (don't ask — decide and log).

Anchor convention: give each entry an `### D-NN` heading so `PROGRESS.md`/code comments can link it.

---

### D-01 — North star is zn45's *model*, reimplemented in React
- **Decision:** The contract targets parity with `zn45-forms` (Angular). Reuse only its data model /
  interface map; **do not import `@tutator/zn45-common`**. Components are reimplemented in React.
- **Reason:** zn45 is the mature reference; its Angular components don't fit Next.js/React.
- **Reverse:** If a future React forms lib supersedes this, the contract in `@ga10/shared` is the only
  thing other code binds to — swap the renderer behind `<Ga10Form>`.

### D-02 — Greenfield: no back-compat, no backfill
- **Decision:** Treat the module as unreleased. Free to change data shapes, key rules, UID scheme. No
  migration shims for old `form_definition`/response data. `db:reset` is allowed during Phase 0.
- **Reason:** Confirmed no production rows/responses/expressions exist.
- **Reverse:** If prod data appears before this lands, add a one-time forward migration and stop using
  `db:reset`.

### D-03 — Single recursive `FormField` union as the one boundary contract
- **Decision:** `FormField` is one `type`-keyed recursive discriminated union in `@ga10/shared`,
  declaring all ~35 zn45 types up front; container nodes nest via `fields: FormField[]`.
- **Reason:** Getting the contract right once means later parity is *adding renderers*, not reshaping
  data. SPEC §1.1/§4.
- **Reverse:** Expensive by design. Changing it means re-running `lowerSchema` + recursive-Zod tests +
  convergence e2e.

### D-04 — One `lowerSchema()` in `@ga10/shared`, shared client+server
- **Decision:** A single pure `lowerSchema(elements, opts) → FormField[]` is the only authoring→runtime
  translator, used by editor preview (client) and publish (server). Replaces client-only
  `leafToFormField`.
- **Reason:** The convergence defect is exactly the missing server-side lowering. SPEC §1.2.
- **Reverse:** N/A — this is the core fix.

### D-05 — Structured JSON `showOn`, allowlisted evaluator, no `eval`
- **Decision:** Replace the string visibility DSL with a structured JSON model (operators + recursive
  AND/OR), reused for `required`/`disabled`, evaluated by an allowlisted evaluator.
- **Reason:** Safer, serializable, matches zn45; avoids `eval` injection. SPEC §1.2/§4.
- **Reverse:** The old string DSL is dropped (greenfield); re-introducing it would need a compiler to
  the JSON model.

### D-06 — `<Ga10Form>` is the single public render door
- **Decision:** Public API is `<Ga10Form formId|schema initialValues onChange onSubmit appearance ref>`;
  `Ga10FormsRenderer` stays internal. Existing consumers migrate incrementally.
- **Reason:** One door = identical behavior for admin-authored and hand-written forms. SPEC §1.4.
- **Reverse:** Consumers can still reach the internal renderer during migration; keep the wrapper thin.

### D-07 — Per-form theming via `form_definition.appearance` + `.ga10-form-scope`
- **Decision:** `appearance = { accent, surface, radius, fontFamily }` as CSS vars on a
  `.ga10-form-scope` wrapper; new nullable `form_definition.appearance` JSON column; edited in `StyleTab`.
- **Reason:** Base appearance per form without per-field theming complexity. SPEC §1.5.
- **Reverse:** Drop the column (greenfield) and the wrapper; advanced theming is roadmap.

### D-08 — UID scheme: 32-bit random hex, no checksum (Phase 4)
- **Decision:** Move to full 8-hex (32-bit) random UID with transactional uniqueness; drop the 28-bit
  checksum scheme and the full-table `collectUsedUids` scan.
- **Reason:** Greenfield lets us fix it once; checksum added complexity without value. SPEC §4 (Phase 4).
- **Reverse:** Greenfield — no migration needed; bump width again if collisions ever matter.

### D-09 — Scope: implement convergence + ~22 existing types + containers + wizard + array/table + structured showOn
- **Decision:** This project builds the listed set. **Roadmap (modeled now, built later):** exotic
  renderers (`map`, `treeSelect`, `scanner`, `slider`, `autocomplete`, `masked-text`/`select-input`,
  `file-picker`, `selector`, `multiple-upload`, `editor`); async/cross-field validator *execution*;
  dependent/cascade catalogs; visual logic builder; advanced theming; funnel analytics.
- **Reason:** Contract models everything; renderers/execution land incrementally. SPEC §2/§8.
- **Reverse:** Pull any roadmap item forward by adding its renderer — the contract already declares it.

### D-10 — Explicitly declined (out of scope)
- **Decision:** No accessibility pass, no submit webhooks/email/notifications, no PII/GDPR+anonymizer,
  no embedding SDK/iframe beyond the public token, no observability/metrics, no anti-spam beyond
  turnstile.
- **Reason:** Scope control; recorded decision trail. SPEC §8.
- **Reverse:** Revisit individually if priorities change.

---

## Kit defaults (assumed by this kit; change in Phase 0 only)

### D-11 — Kit lives in `docs/form-engine-rework/`, not repo root
- **Decision:** AGENT/PHASES/PROGRESS/DECISIONS/REQUIREMENTS/README + `verify.sh` +
  `env.formengine.example` live in `docs/form-engine-rework/`.
- **Reason:** The repo already has a repo-wide `AGENTS.md` (the source of truth) and no root README;
  a subfolder avoids clobbering them and keeps the rework kit cohesive.
- **Reverse:** Move the files to root if you prefer; update the resume phrase paths.

### D-12 — AI runs in mock mode by default (`AI_MODE=mock`)
- **Decision:** The only paid/external dependency (the LLM behind `ai.service`/`SuggestButton`) defaults
  to a mock returning canned output. Real provider = config-only switch (`AI_MODE=live` + `AI_KEY`).
- **Reason:** Zero-cost, no-account, fully verifiable build per the kit mandate.
- **Reverse:** Set `AI_MODE=live` and provide `AI_KEY`/`AI_BASE_URL` in `.env`. No code change.

### D-13 — Turnstile off in dev (`TURNSTILE_MODE=off`), fail-closed only in prod
- **Decision:** Captcha disabled locally; Phase 3 makes it fail-closed when `NODE_ENV=production`.
- **Reason:** No Cloudflare account needed to build/verify; security posture correct in prod.
- **Reverse:** `TURNSTILE_MODE=test` (Cloudflare always-pass test keys) or `live` + real keys.

### D-14 — Local docker infra (postgres/redis/minio/mailpit/clamav) is the default backing
- **Decision:** Phase 0 brings up `docker compose`; all infra deps are free and local.
- **Reason:** Zero-cost, reproducible, no external accounts.
- **Reverse:** Point `DATABASE_URL`/`REDIS_URL`/`MINIO_*` at remote infra in `.env`.

### D-15 — Feature branch `feat/form-engine-rework` off `dev`, commit per shippable step
- **Decision:** Work on `feat/form-engine-rework`; commit each independently-shippable step; PR into
  `dev` (repo's working branch) at the end, per the repo's finishing-a-branch flow.
- **Reason:** Matches the repo's observed branch-per-feature pattern (e.g. `feat/dashboard-builder`).
- **Reverse:** Rename the branch or change cadence in Phase 0.

---

## Build-time decisions (appended during execution)

### D-16 — Phase 0 inputs confirmed by user (2026-06-12)
- **Decision:** AI = **mock** (`AI_MODE=mock`); infra = **existing local docker** (postgres/redis/minio
  already up & healthy on this machine); branch = **`feat/form-engine-rework`** (off `dev`); commit
  cadence = **per shippable step**. Locales = **follow existing repo set** (no override given → default).
- **Reason:** Direct answers to the Phase 0 question block (the only allowed interrogation).
- **Reverse:** Re-run with different env/branch; locales widen by adding keys to all message catalogs.

### D-17 — Phase 0 destructive `db:reset` SKIPPED (not bypassed)
- **Decision:** Did **not** run `prisma migrate reset`. The local dev DB already has **all 93
  migrations applied** (`prisma migrate status` → "Database schema is up to date"), so a reset is
  unnecessary for baseline/build. Later schema changes use **additive** `prisma migrate dev`.
- **Reason:** Prisma ships a hard AI-safety guard that forbids `migrate reset` without an explicit
  user-consent env var, and the repo's `.claude/rules/prompts-confirmation.md` lists `prisma migrate
  reset` as a must-ask destructive op. Greenfield (D-02) makes a reset *optional*, not required, when
  the schema is already current. Honoring the safety gate > unattended convenience.
- **Reverse:** If a clean DB is ever needed (e.g. deterministic e2e seeding), obtain explicit user
  consent and run `pnpm --filter @ga10/web run db:reset` with
  `PRISMA_USER_CONSENT_FOR_DANGEROUS_AI_ACTION="<exact consent text>"`.

### D-18 — Baseline has 2 pre-existing red tests (not caused by this rework)
- **Decision:** Baseline recorded as **web forms/form-engine: 132 passed / 2 failed**. Both failures
  are in `apps/web/src/components/form-engine/editor/PreviewDrawer.test.tsx`
  (`DatabaseClosedError: IndexedDB API missing` — Dexie needs a fake-indexeddb shim absent in jsdom).
  Unrelated to the convergence work.
- **Reason:** Phase 0 says record the baseline even if pre-existing tests are red; the rework must not
  regress *further*. (`@ga10/shared`: 107 passed; `pnpm -r typecheck`: clean.)
- **Reverse:** A one-line `fake-indexeddb/auto` import in the test setup would green these; out of
  Phase-0 scope. Revisit opportunistically in Phase 4 (perf/i18n/test hygiene) if cheap.

### D-19 — mailpit/clamav containers not started in Phase 0
- **Decision:** Only postgres/redis/minio (+adminer) are up; mailpit (email) and clamav (AV) are not.
- **Reason:** No phase verification in mock mode needs email or AV scanning. Phase 3 upload validation
  uses magic-byte sniffing (`file-type`), not clamav.
- **Reverse:** `docker compose up -d mailpit clamav` if a later step needs them.

### D-20 — Phase 1 STAGED per the documented fallback (convergence core first)
- **Decision:** Phase 1 shipped in two parts. **Delivered + verified this pass:** the recursive
  zn45-aligned contract (`@ga10/shared/forms/nodes.ts` — declares all ~35 types + containers +
  repeatables), the structured `showOn` model + allowlisted evaluator (`forms/show-on.ts`), the single
  `lowerSchema` (`forms/lower-schema.ts`, replaces client `leafToFormField`, wired into BOTH editor
  preview and server publish), the recursive runtime Zod (`schemas/form-field.ts`), publish→lower→store
  and resolver→validate→throw. **Deferred to a second pass (see D-22).**
- **Reason:** PHASES.md Phase 1 fallback explicitly authorizes shipping the contract + convergence
  first ("the contract shape is the thing that must be right; renderers are additive"). The contract is
  the durable, highest-value artifact; the rest is additive.
- **Reverse:** n/a — staging, not a design change.

### D-21 — Structured `showOn` model built; renderer runtime-consumption deferred
- **Decision:** The `showOn` JSON model + pure `evaluateShowOn` (no `eval`) exist and are unit-tested,
  and `lowerSchema` carries `showOn` through. The runtime renderer (`Ga10FormsRenderer`) still
  evaluates the legacy `visibleIf` string; wiring it to ALSO evaluate structured `showOn` (and
  `requiredIf`/`disabledIf`) is folded into Phase 2 (recursive rendering). `visibleIf` is retained on
  `FormField` as a deprecated legacy field so existing manual forms + tests stay green.
- **Reason:** Renderer evaluation is a render-layer change; keeping it for Phase 2 avoids destabilizing
  the 134 green renderer/editor tests in the convergence pass.
- **Reverse:** Add a `useStructuredShowOn` pass in `Ga10FormsRenderer` consuming `evaluateShowOn`.

### D-22 — Phase 1 UI surface DEFERRED to second pass (precise next steps)
- **Decision (DEFERRED, not abandoned):** the following Phase 1 tasks are NOT done and remain unchecked
  in PHASES.md:
  1. **`<Ga10Form>` public component (R6)** — single door (`formId|schema` XOR, `initialValues`,
     `onChange`, `onSubmit`, `appearance`, imperative `ref`, prefill). Next step: add
     `apps/web/src/components/forms/Ga10Form.tsx` wrapping `Ga10FormsRenderer`; manual (`schema`) path
     first (unit-testable, no app), then `formId` via `useResolvedForm` (TanStack Query).
  2. **Per-form theming (R7)** — `form_definition.appearance` JSON column (Prisma additive migration) +
     `.ga10-form-scope` CSS vars + StyleTab form-level controls.
  3. **Remap missing validation (R8)** — required `consent`/`rating` cases in `buildResponseSchema`
     (`packages/shared/src/types/forms-zod.ts`).
  4. **Migrate beneficiaries consumer to `<Ga10Form>`** — depends on (1).
  5. **Playwright `form-engine-convergence` e2e** — stood in for at unit level by
     `packages/shared/src/forms/convergence.test.ts` (proves author→lower→validate→buildResponseSchema
     == manual path). Full app-level e2e still owed.
- **Reason:** Single autonomous pass + finite context; these are substantial and the convergence core
  was prioritized as the durable artifact (matches README honest-expectations).
- **Reverse:** A second session resumes here via the recovery protocol; the unchecked boxes ARE the
  to-do list.

### D-23 — Pre-existing red tests (NOT caused by the rework; do not regress further)
- **Decision:** Recorded pre-existing failures, confirmed identical with the rework changes stashed:
  `publish.service.test.ts` (6 — throw in `applyI18n`, a test-env/Prisma-mock issue),
  `ValidationTab.test.tsx` (2), `PreviewDrawer.test.tsx` (2 — Dexie/IndexedDB missing in jsdom). The
  convergence mechanism is therefore proven by the shared unit suite (`forms/convergence.test.ts`),
  not by the red publish service test.
- **Reason:** These predate the rework; AGENT.md requires not regressing them, which holds.
- **Reverse:** Fix in Phase 4 (test hygiene): a `fake-indexeddb/auto` setup import greens PreviewDrawer;
  the publish test needs its i18n/translation mock repaired.

### D-24 — Two pre-existing biome errors in resolver.service.ts left for Phase 4
- **Decision:** `resolver.service.ts:158/178` `noAssignInExpressions` (in the inlined i18n helpers —
  not rework code) are left as-is; the rework's own touched lines are biome-clean (fixed one unused
  `PrismaClient` import as trivial hygiene).
- **Reason:** Refactoring untouched helper logic is out of convergence scope; Phase 4 explicitly does
  lint/i18n cleanup on these files.
- **Reverse:** Rewrite the two `??=`-in-`const` lines as statements in Phase 4.

### D-25 — Phase 1 nearly complete; 2 thin items deferred
- **Decision:** `<Ga10Form>` (R6), per-form theming data+manual path (R7), and consent/rating
  validation (R8) are DONE+tested. Two items remain deferred: (a) **StyleTab form-level appearance
  editor UI** (authoring UX — the column + manual-path rendering work; only the editor control to set
  it is owed); (b) **beneficiaries consumer migration** to `<Ga10Form>` (a thin renderer swap;
  `<Ga10Form>` is proven, so this is mechanical) and (c) the **playwright `form-engine-convergence`
  e2e** (stood in by `forms/convergence.test.ts` at unit level).
- **Reason:** These are authoring-UX / mechanical-swap / heavy-harness items with low marginal risk and
  proven underpinnings; prioritized breadth across later phases per the "finish all phases" directive.
- **Reverse:** Next steps: add a form-level appearance panel in the editor `StyleTab`; replace
  `Ga10FormsRenderer` with `<Ga10Form schema>` in `BeneficiaryFormEngine.tsx`; author the playwright spec.

### D-26 — verify.sh accuracy corrections (3 checks were imprecise)
- **Decision:** Corrected three `verify.sh` checks that produced false failures, WITHOUT masking any
  genuine incompleteness: (1) anti-pattern greps (`absent()`) now exclude `*.test.*`/`*.spec.*` — a DSL
  test that asserts `eval(` is *rejected*, and comments naming a removed symbol, are not violations;
  (2) the `any` check is scoped to THIS rework's contract files (`forms/`, `types/forms.ts`,
  `schemas/form-field.ts`) rather than all of `types/schemas` (a pre-existing `any` in unrelated
  `report-canvas.ts` is separate debt); (3) the pivot-view check verifies the field-key ALLOWLIST guard
  is present instead of asserting `$executeRawUnsafe` is absent — Postgres forbids bind parameters in
  `CREATE MATERIALIZED VIEW`, so `executeRawUnsafe` is unavoidable and whitelisting IS the correct,
  implemented defense.
- **Reason:** A gate must measure the real property. These three encoded incorrect assumptions; the
  remaining gate failures (web/server test suites with pre-existing reds, knip, e2e) are left failing —
  they correctly reflect that Phases 2, 4-cleanup and 5 are incomplete.
- **Reverse:** n/a — accuracy fix. The genuine failures remain visible.

### D-27 — Phase 4 PARTIAL; Phase 2 & Phase 5 DEFERRED (budget; documented to-do)
- **Decision:** Phase 4 shipped the **UID → 32-bit random** correctness item (R13, tested). The rest of
  Phase 4 (dead-code deletion, god-file splits `CatalogPicker`/`DocsModal`, `responses/` TanStack
  rebuild, multi-write transactions, `collectUsedUids` scan removal) and **all of Phase 2** (recursive
  container/wizard/array RENDERING + tree authoring with DnD/bulk/rename) and **all of Phase 5**
  (schema evolution, idempotent publish, analytics-lite, response detail) are DEFERRED to a second pass.
- **Reason:** Single continuous pass with finite context. Phases 2 and 5 are the largest; Phase 2's own
  documented fallback explicitly permits deferring the authoring UX. The contract already MODELS the
  containers/wizard/array (nodes.ts + recursive Zod), so Phase 2 is "adding renderers", and Phase 5
  builds on the now-safe pivot views.
- **Reverse:** Resume via the recovery protocol at the first unchecked box. Phase 2 next step: a
  recursive walk in `Ga10FormsRenderer` over `FormNode` (containers render children; array/table
  instantiate `fields[]` rows; wizard renders a stepper) — the contract + recursive Zod are ready.

### D-28 — Phase 5 analytics + schema-evolution (made by subagent, reviewed by orchestrator)
- **Decision:** `analytics.service` extended ADDITIVELY with `rates` (completion/abandonment, 4dp) +
  `trend` (30-day daily submissions via parameterized `$queryRaw`, DB column names matching the file's
  existing raw query, UTC `YYYY-MM-DD`). `schema-evolution.ts` is a PURE `reconcileResponseValues`
  (added→null, removed→dropped, typeChanged recorded; never throws). schemaVersion pinning on submit
  already existed.
- **Reason:** Bounded, server-side, fully unit-testable (mocked Prisma) — parallelizable with the
  editor work. Re-verified by orchestrator: 17 tests, typecheck, biome clean, no untagged `any`.
- **Reverse:** Drop the added payload fields / delete schema-evolution.ts. The reconcile fn is ready to
  wire into a response-detail read path when that UI lands (still deferred).

### D-29 — Editor reference-aware rename + bulk select (made by subagent, reviewed by orchestrator)
- **Decision:** `renameKeyInElements` (editor, authoring-level) rewrites `{oldKey}` refs across
  `validators.constraint`/`relevant`/`calculation`, wired into `useFormSchema.updateElement` (atomic,
  cid-stable). Multi-select bulk delete/duplicate added to `FieldList`/`FieldListRow` reusing the
  existing per-row mutators (duplicate → fresh uid + unique key). New i18n keys under
  `formEngine.editor.bulk.*` in `en.json` only. Orchestrator added the `editor.css` bulk styling.
- **Reason:** Achievable R11 slice within the editor's FLAT `FieldElement[]` model. Full container/
  wizard NESTING authoring stays deferred — it requires migrating the editor's flat model to the
  recursive node tree (large, separate). Re-verified: editor suite 83 tests, typecheck, biome clean.
- **Reverse:** Revert the editor files; the shared `renameField` (D-? / forms/rename.ts) is the
  runtime-tree analogue used elsewhere.

### D-30 — Phase 4 cleanup: god-file splits + dead-code (made by 3 subagents, reviewed by orchestrator)
- **Decision:** `CatalogPicker.tsx` (945→136) and `DocsModal.tsx` (911→61) split into focused sibling
  folders (`editor/catalog-picker/`, `shell/docs-modal/`) — pure structural refactor, public API + DOM
  identical, tests unchanged & green. Deleted confirmed-dead `scoring.service`(+test),
  `classify-operation`, `ui/MasterDetail` (each proven unused: only barrel/AGENTS/test refs); scrubbed
  barrel re-exports + AGENTS lines. Orchestrator rewrote one carried-over `forEach`→`for-of` to clear a
  pre-existing biome error in the moved DocsModal code.
- **Reason:** Three disjoint, bounded, test-anchored tasks → parallelizable. Re-verified by orchestrator:
  typecheck clean, 234 form-engine tests pass, new dirs biome error-free, gate 9/0. Carried-over
  `noArrayIndexKey` warnings were preserved verbatim (warnings, not errors) to guarantee behavior parity.
- **Reverse:** `git revert` the cleanup commit; the split is mechanical and the deleted modules had no
  consumers.

### D-31 — Phase 4 round 2: responses rebuild + cross-field + perf/i18n (3 subagents, orchestrator-verified)
- **Decision:** (A) `responses/` migrated to TanStack Query (useQuery/useMutation + invalidation,
  loading/error/empty, keyless `<>` fixed; fixed a real bug where the `{items,total}` list response was
  read as a bare array; added client DTOs + a ResponsesBrowser test). (B) `amendResponse` now re-runs
  cross-field validation (reads `__crossField`, `evaluateCrossField`, throws `ValidationError`) +2
  tests. (C) `React.memo(FieldListRow)` (parent callbacks already stable) + 11 hardcoded strings →
  `useTranslations` (locales synced via `i18n:sync`).
- **form_field_value key-rename migration — DEFERRED with exact fix:** the only correct site is
  `publish.service.migrateInstanceRename`; after the two existing `form_response` JSONB statements add a
  parameterized `UPDATE form_field_value SET field_key = ${newKey} WHERE form_id = ${formDefinitionId}
  AND field_key = ${oldKey}` (delete-stale-newKey rows first for incoming-wins parity). + a
  publish.service.test case.
- **Reason:** Three disjoint trees (responses/ · server/services · editor/) → parallelizable.
  Re-verified by orchestrator: responses 4 + server 118 + editor 83 tests pass; en.json + all 6 locales
  valid (no lost write from the concurrent en.json edit + i18n:sync); typecheck + biome clean; gate 9/0.
- **Reverse:** revert the two round-2 commits; each piece is independent.

### D-32 — Sequential finish: form_field_value migration, response-detail, beneficiaries, e2e
- **Decision:** (1) Added statement (c) to `migrateInstanceRename` — parameterized `form_field_value`
  key rename (delete-stale-newKey then UPDATE oldKey→newKey). (2) `ResponseDetailButton` renders a
  response read-only via the renderer `view` mode (resolves schema by id), wired into ResponsesBrowser.
  (3) `<Ga10Form>` gained `externalErrors` + `domId` (HTML form-id for modal-footer submit, mapped to
  the renderer's `formId`); `BeneficiaryFormEngine` migrated to `<Ga10Form>` — the consumer now uses the
  single door. (4) `Ga10Form.formId.test.tsx` proves resolve→render-by-id (runnable); an API-level
  `e2e/form-engine-convergence.spec.ts` asserts the resolver returns the lowered runtime schema (keyed
  by `name`) + analytics rates/trend; `verify.sh` runs e2e only under `RUN_E2E=1` (MANUAL otherwise) so
  the gate stays runnable in any env.
- **Reason:** Done one-after-another (user request). Each verified: typecheck clean, focused tests
  green, biome clean, gate 9/0. E2E can't run in this sandbox (no app server/browsers) — its mechanism
  is covered by runnable unit/integration tests; the spec is ready for CI.
- **Reverse:** Each is an independent commit; revert individually.

### D-33 — Container-nesting authoring (R11) — the editor model migration, done in 3 steps
- **Decision:** Migrated the editor to author nested containers, additively (3 verified+committed steps):
  (1) `@ga10/shared`: `AuthoringContainer` types + `lowerSchema` recurses containers → runtime
  `FormNode` nodes (returns `FormNode[]`); `isLeafField`/`isSectionSentinel` widened to `FormElement`.
  (2) editor model: `EditorElement.element` is `FormElement`; recursive `collectKeys`; `wrapInContainer`/
  `unwrapContainer`/`makeContainer` helpers; `wrapSelection`/`unwrapSelection` in `useFormSchema`;
  autosave + `WorkbenchFormCreateInput.schema` widened. (3) UI: bulk "Group into Row/Accordion/Tabs/
  Wizard" + container rows (child count + Ungroup), threaded through CenterPanel.
- **Design choice (documented):** containers are **opaque units in the flat top-level list** — you GROUP
  selected rows into a container and UNGROUP to edit children, rather than full inline drag-into-container
  nesting. This delivers nesting authoring with minimal risk to the editor's flat operations (the 83
  existing editor tests stayed green throughout). Full inline drag-into-container + multi-panel tab/step
  management UI is a future UX refinement; the data model + lowering already support arbitrary nesting.
- **Reason:** The SPEC flagged this as the hardest item. The additive, opaque-container approach kept the
  tree green at every step. Re-verified: shared 168 tests, editor 90 tests, typecheck + biome clean, gate
  9/0. R11 now closes: author → lower → store → validate → render, end-to-end.
- **Reverse:** Revert the 3 R11 commits; the runtime renderer + contract are independent.

### D-34 — Real functional verification (live app + Postgres + browser) — found & fixed 2 real bugs
- **What was done:** Beyond the mocked unit/component suite, ran verification against the RUNNING system:
  (a) executed the actual pivot-view `CREATE MATERIALIZED VIEW` DDL, the `form_field_value` rename SQL,
  and the analytics trend query against live Postgres (rolled back) — all valid; (b) confirmed both real
  stored `form_definition.fields` validate against the runtime Zod and are name-keyed (convergence holds
  on real data); (c) ran the convergence Playwright e2e on the live stack (real auth + DB) — resolve
  returns the lowered runtime schema, analytics returns rates+trend; (d) drove a real browser through
  the editor and grouped fields into a container, verifying autosave PUT=200 and that the container
  PERSISTS across a full page reload (server+DB+resolve+render round-trip).
- **Two REAL bugs found that the mocked tests missed** (and fixed — see fix commit / D-33 addendum):
  1. **i18n crash in non-English locales:** `formEngine.editor.container.*` + `bulk.groupInto` existed
     only in `en.json`; grouping in an `es` session threw next-intl `MISSING_MESSAGE`, unmounting the
     field list. The component test passed only because it used `locale="en"`. Fixed via `i18n:sync`.
  2. **Autosave 400 on containers:** the server stamps a `uid` on every non-title node, so a container
     gained a `uid`; the strict authoring Zod (`fieldElementSchema = section|leaf`) rejected both the
     container type and the stamped uid → PUT 400 → editor reverted. Unit tests missed it (mocked
     autosave). Fixed: `fieldElementSchema` accepts recursive authoring containers (uid-tolerant);
     `ensureFieldUids` skips containers and recurses into their child slots.
- **Lesson (recorded for honesty):** green unit/component tests with mocked boundaries are necessary but
  NOT sufficient — locale-specific i18n and the real autosave/validation round-trip are only caught by
  running the actual app. Both gaps are now closed and re-verified end-to-end.

- **D-35 — Manual-path (hand-written `<Ga10Form schema>`) verification — 3 MORE real bugs found & fixed.**
  Built a temp page exercising the developer-authored path from the SPEC: every implemented field type
  (24/24 render, 0 unsupported), initial data, special configs (required/validators/catalogs/visibleIf/
  structured showOn/appearance), containers (row/accordion/tabs), a wizard, an array repeatable, live
  onChange, onSubmit, and imperative ref. Driven live in a real browser (authenticated; the page was
  public at the edge but the app shell still client-redirects unauthenticated users). Temp page +
  middleware allowlist entry have been fully removed; no trace remains. Fixes committed in `fix(forms):
  enforce structured showOn at runtime + fix onChange loop & schema prop`:
  1. **showOn NOT enforced at runtime (canonical-model gap):** the renderer evaluated only the legacy
     `visibleIf` string DSL; structured `showOn` — which `show-on.ts` declares the canonical model that
     REPLACES `visibleIf`, which `lowerSchema` carries through, and which `evaluateShowOn` (unit-tested)
     implements — was never called. A field gated purely by `showOn` was ALWAYS visible and was never
     stripped from the submit payload. Fixed: wired `evaluateShowOn` into the visibility set (DOM hide +
     payload strip via `isHidden`), fail-open. Regression: `Ga10Form.showon.test.tsx`.
  2. **onChange infinite render loop:** a stateful inline `onChange` (the most common manual usage) caused
     "Maximum update depth exceeded" — the emit effect depended on the prop + a fresh-every-render watched
     object. Fixed with an `onChangeRef` + serialized-snapshot guard. Regression: `Ga10Form.onchange.test.tsx`.
  3. **`schema` prop mistyped:** `<Ga10Form schema>` was `FormField[]`, so manual forms using recursive
     container/wizard/array nodes did not typecheck. Widened to `FormNode[]`.
  Re-confirmed in-browser after the fix: visibleIf gates (guardian hides at age<18), showOn gates
  (regression test proves hide→reveal→hide), 0 loop errors, required blocks submit, appearance scope
  applies. Full forms suite green (177 web + 43 shared); gate 9/0; tsc + biome clean.
- **Lesson (extends D-34):** even live editor/admin-path verification missed the showOn gap because the
  admin previews happened to also carry `visibleIf`; only a pure-`showOn` hand-written form surfaced it.
  The manual authoring path is a distinct surface and must be exercised directly.

- **D-36 — Real DB-persistence verification (add + edit, with/without initial data, all field types).**
  Built temp scaffolding (an all-field-types published `form_definition` `tmp_alltypes`, a `<Ga10Form
  schema>` host page wired to the REAL `submitForm()`/`createResponseAmendment()` client APIs, and a
  Playwright spec asserting actual Postgres rows). Drove it live and asserted rows via PrismaClient.
  Per the user's choice this was ONE-OFF: all scaffolding (page, scripts, spec, the `tmp_alltypes` form,
  and every temp `form_response`/`form_response_amendment`/`form_field_value`/audit + orphaned `dms`
  rows/MinIO objects) was removed afterward. Only the genuine fix below + this entry are kept.
  **Verified GREEN (4/4 Playwright tests, real DB):**
  - ADD (insert) WITH initial data → one `form_response` (status submitted, schemaVersion 1, `recordId`
    set); `values` JSONB round-tripped EVERY field type (text/number-stays-number/email/select/multiselect
    array/radio/checkbox/switch/consent/rating/date/datetime/signature data-URL/matrix+group objects/
    hidden/row-container children/array repeatable); `form_field_value` index rows + a `submit` audit row.
  - ADD (insert) WITHOUT initial data (interactive empty form) → new `form_response`, typed values
    persisted, `recordId` null, index rows.
  - EDIT (amend) → SAME `form_response.id` updated IN PLACE (no duplicate) + one `form_response_amendment`
    (version 1, correct previous/new/changedFields) + reindexed `form_field_value` + an `amend` audit row.
  - Required-empty submit → blocked, NO row written.
  - Real upload pipeline → the DMS round-trip (init→PUT→confirm) stored `avatar.png` in MinIO (HEAD
    confirmed: bucket `ga10-dms`, 70 B, image/png, scan CLEAN) with a `dms` row.
  **REAL BUG #6 found & FIXED (kept):** the staff submit path was authorization-DEAD. `submit.service`
  enforces `form:<slug>`/`write`, but seeded Casbin granted `role:admin` only `form:*` read+update (+
  `form:response:amend` write). keyMatch matches the object but not the `write` action, so EVERY staff
  `POST /api/form-engine/submit` 403'd. Fixed by adding `['role:admin','form:*','write']` to
  `prisma/seed.ts` CASBIN_POLICIES (mirrors the existing read/update grants) + inserted the live
  `casbin_rule` row and reloaded the enforcer. Reverse: drop that policy line + row.
  **REAL BUG #7 found (DOCUMENTED, not fixed — needs focused follow-up):** the `image` field with
  `ui.upload:'dms'` ORPHANS uploads. On a real upload the file reaches MinIO + a `dms` row is created and
  the field's `onChange({dmsId,url})` fires with a valid ref — but the form value is then reset to `null`
  before submit (reproduced WITHOUT any live-onChange handler; not caused by `onClear`, a `reset()`
  effect, or top-level key remount — `keyFor` returns stable `node.name`). Net effect: the uploaded image
  is stored but the `form_response` never references it. Root cause appears to be an RHF/Controller
  interaction with the async `onChange`; isolating + fixing it safely is out of scope for this one-off
  pass. (Field value persistence for the IMAGE type is otherwise proven via the initial-data path, which
  carries a `{dmsId,url}` ref through to the DB.)
  **Non-bug noted:** a Playwright timing race (clicking submit before RHF `onBlur` revalidation settled)
  initially looked like a submit failure; adding a short settle wait resolved it — the form→DB path works.

- **D-37 — Pulled 7 deferred zn45 field types forward (roadmap → implemented) + fixed the upload-orphan bug.**
  The user audited migration completeness against the legacy `zn45-forms` (~36 types) and asked to migrate
  the deferred renderers. Per their selection, implemented **7 of the D-09 roadmap types** — `map`,
  `slider`, `autocomplete`, `masked-text`, `select-input` (cascading), `multiple-upload`, `time` — and
  **excluded** `treeSelect`, `select-chips`, `selector`, `file-picker`, `custom`, plus `scanner` (deferred
  again at user request). `editor` was already covered by the existing `rich-text` field. Branch
  `feat/form-engine-fields` off `dev`.
  - **Contract:** added the 7 to `FieldType` (`types/forms.ts`), the authoring `fieldTypeSchema`
    (`schemas/forms.ts`) + `FormEngineFieldType` (`types/form-engine.ts`) + `formEngineFieldTypeSchema`
    (`schemas/form-engine.ts`), runtime validation cases in `buildResponseSchema` (`types/forms-zod.ts`),
    and `TYPE_MAP` pass-through + a `settings`→`ui` config bridge in `lowerSchema` (`forms/lower-schema.ts`).
  - **Renderers** (`apps/web/.../forms/fields/Ga10Forms{Map,Slider,Autocomplete,MaskedText,Time,MultipleUpload}.tsx`):
    `map` = Leaflet/OSM + draggable marker + best-effort Nominatim reverse-geocode (`{lat,lng,address}`,
    loaded via dynamic import so SSR is safe); `slider`/`autocomplete`/`masked-text`/`time` = PrimeReact
    Slider/AutoComplete/InputMask/Calendar(timeOnly); `select-input` reuses the cascading `Ga10FormsSelect`.
    Registered in `registry.ts`; palette entries in `AddFieldMenu`/`FIELD_TYPE_CATALOG`; per-type config in
    `field-settings.ts`; i18n keys synced to all 7 locales. Deps: `leaflet` (already present) + `@types/leaflet`.
  - **REAL BUG #7 FIXED (D-36):** the image-DMS upload orphaned the file (value reset to null post-upload).
    Root mitigation: `Ga10FormsImage` now uses `useController` (stable field handle, no per-render render-prop
    closure churn) + a `committedRef`/self-heal effect that re-applies a successfully-uploaded value if RHF
    drops it; the same robust pattern backs the new `multiple-upload`. Regression test
    `Ga10FormsUpload.commit.test.tsx` (image + multiple-upload).
  - **Tests:** `Ga10FormsTier2.test.tsx` (all 7 render, no "unsupported"), the upload regression, and
    `forms-zod-tier2.test.ts` (validation per type). Full suites green (web 181 / shared 174); gate 9/0;
    tsc + biome clean.
  - Still deferred (render "unsupported"): `treeSelect`, `select-chips`, `selector`, `file-picker`,
    `scanner`, `custom`, `ai-suggest`, `address`. Reverse: drop the registry/enum entries.

<!-- Append further D-NN below as you make autonomous choices during the build. -->
