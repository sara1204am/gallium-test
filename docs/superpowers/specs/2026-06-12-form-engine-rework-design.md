# Form Engine Rework — Design Spec

**Date:** 2026-06-12
**Author:** Abel (with Claude)
**Status:** Draft — pending review
**Module:** `/admin/form-engine` (authoring) + `components/forms` (runtime) + `@ga10/shared` (contracts)

---

## 1. Context & Problem

The Form Engine is Gallium's form-authoring studio. Intended purpose:

1. A **dynamic forms system**: author custom forms (registration, contact, feedback, …) in the
   admin, integrate them anywhere in the platform **by form ID alone**, store responses, analyze them.
2. A form receives **initial values**, is **customizable in appearance**, and **emits values to its
   parent** (live + on submit) so the parent handles them however it wants.
3. The **same rendering/logic core is shared** so a developer can hand-write a form in `.tsx`
   (passing schema + initial values + config) and it renders and emits **identically** to
   admin-authored forms.

An audit (2026-06-12) found the architecture is ~70% there but with a structural defect plus security
and quality debt. Crucially, the team has a **mature reference implementation** — `zn45-forms`
(Angular, types in `@tutator/zn45-common`) — whose data-model is the agreed **target for parity**.
Gallium's current model is a much poorer subset of it.

### 1.1 The structural defect (convergence)
The shared renderer `Ga10FormsRenderer` consumes runtime-shape `FormField[]` (keyed by `field.name`,
top-level `required`, `catalog:{}`, literal labels, DSL `visibleIf`). The **manual path**
(`BeneficiaryFormEngine`) feeds that shape and works. The **admin publish path** writes *authoring*
shape (`key`, nested `validators`, `catalogCode`, i18n-key labels, XLSForm expressions) into
`form_definition.fields` with **no lowering on the server** (`resolver.parseFields` casts blindly). A
real publish therefore produces an unrenderable form. The one lowering function (`leafToFormField` in
`preview-adapter.ts`) runs only client-side for the editor preview.

### 1.2 The model gap vs zn45 (parity target)
zn45's model is a **single recursive discriminated union** `Zn45FormsFieldI` keyed on `type`, with:
- **Layout containers** (`row`, `column`, `accordion`/collapsible, `tabs`, `title`, `message`) whose
  child slot is always `fields: FieldI[]` — fully recursive nesting.
- **Multi-step** (`wizard` + `steps[]`) with stepper, per-step validation, navigation, summary.
- **Repeatables** (`array`, `table`) with row schema = `fields[]`, min/max, sortable, confirm-delete,
  numeration.
- ~28 **input types** (incl. `map`, `treeSelect`, `scanner`, `slider`, `autocomplete`, `masked-text`,
  `select-input`, `signature`, `select-chips`, `selector`, `file-picker`, `multiple-upload`, `editor`).
- **Structured `show-on`** conditional logic: operators `eq/neq/gt/gte/lt/lte/empty/present/startsWith/
  endsWith/contains`, recursive AND/OR groups (JSON, not a string), + imperative `customShowOn`. The
  **same DSL** is reused for conditional `required`/`disabled` (`Zn45FormPropsI`).
- **Validators**: `BaseValidators` + per-field subset + **async** (HTTP-or-fn) + **cross-field** +
  per-field custom messages + DB-uniqueness.
- **Catalogs**: inline / `catalogCode` / `customCatalog` (remote model) + **dependent/cascade**
  (`parentKey` / `catalogCodeDep`).
- Layout via `tailwindcss` class strings.

Gallium today: a **flat** list, no containers, no wizard, no recursive repeatables, ~22 types (several
unvalidated), a string-DSL for visibility, basic kind/args validators. **zn45 is a large superset.**

### 1.3 Security & quality debt (audit)
SQL injection in `pivot-view.service` (raw field-key interpolation); `GET /amendments` has no authz;
no AI-route rate-limit; upload validates MIME by client header only. Plus dead code, god-files
(945/911 lines), the `responses/` subtree bypasses the data layer, no memoization, missing
transactions, a 28-bit UID scheme, non-idempotent publish.

### 1.4 Greenfield (confirmed)
The module is effectively unreleased: no production `form_definition` rows, no real responses, no
authored expressions. We may change data shapes, key rules, and the UID scheme **freely — no backfill,
no back-compat**. This is the one chance to adopt the right (zn45-aligned) contract once.

## 2. Goals / Non-Goals

**Goals**
- One contract (`FormField` — a **zn45-aligned recursive union**), one render engine (`<Ga10Form>`),
  one expression model (structured `showOn`), one lowering function (in `@ga10/shared`).
- Admin-authored and hand-written forms render and emit identically; mount by **ID alone**; pass
  **initial values**; emit **live**; **imperative `ref`** control; **base appearance** per form.
- **The contract models the full zn45 capability set from day one** (containers, wizard, array/table,
  structured logic, rich validators/catalogs) so reaching parity later is *adding renderers*, never
  repainting the contract or migrating data.
- Implement, this project: convergence + the ~22 existing input types remapped + **layout containers**
  (section/accordion/row/column/tabs) + **wizard** + **array/table** + structured `showOn`.
- Close the exploitable security gaps; remove structural debt.

**Non-Goals (Roadmap, see §8)**
- The **exotic field renderers** not present today (`map`, `treeSelect`, `scanner`, `slider`,
  `autocomplete`, `masked-text`/`select-input`, `file-picker`, `selector`, `multiple-upload`,
  `editor`) — modeled in the contract, rendered later.
- Async/cross validators **execution** and dependent/cascade catalogs — modeled now, wired later.
- Visual logic builder, keyboard shortcuts, "jump to errors" panel (A4); advanced theming.
- Explicitly declined: accessibility pass, submit webhooks/notifications, PII/GDPR, embedding SDK,
  observability, anti-spam-beyond-turnstile.

## 3. Approach: single project, five ordered phases

One project (shared contract + files); phases give review/merge checkpoints and ship incrementally.
**This is a large effort** — effectively reimplementing zn45's forms model in React. The
implementation plan (writing-plans) will break each phase into many small, individually-shippable
steps.

```
Phase 1 — Contract & Convergence
Phase 2 — Containers, Wizard & Repeatables
Phase 3 — Security
Phase 4 — Cleanup & Correctness
Phase 5 — Data lifecycle & analytics
```

---

## Phase 1 — Contract & Convergence

### 1.1 zn45-aligned recursive contract
Redesign `FormField` in `@ga10/shared` as a **recursive discriminated union keyed on `type`**,
mirroring zn45's model (reimplemented in gallium — not importing the Angular package):
- **Input fields** extend a `FieldBase` (`name`/`key`, `label`, `defaultValue`, `disabled`, `hidden`,
  `showOn`, `validators`, layout class, …).
- **Structural/layout nodes** (`title`, `message`, `row`, `column`, `accordion`, `tabs`, `wizard`) do
  **not** carry a value; their child slot is `fields: FormField[]` (column nests one level deeper as
  `columns[].fields`; accordion as `items[].fields`; tabs as `tabs[].fields`; wizard as
  `steps[].fields`). Recursion is the whole point.
- The union **declares every zn45 type** (all ~35) even though Phase 1–2 only render a subset; the
  rest map to an "unsupported (coming soon)" placeholder until their renderer lands.
- **Structured `showOn`** (JSON): operator set + recursive AND/OR groups, reused for conditional
  `required`/`disabled`. Replaces the string DSL.
- **Validators**: `BaseValidators` + per-field subset; async/cross-field shapes are modeled now,
  execution deferred (§8).
- **Catalogs**: inline / `catalogCode` / `customCatalog`; dependent/cascade fields modeled now.

### 1.2 Single lowering function in `@ga10/shared`
`lowerSchema(elements, opts) → FormField[]` — the single authoring→runtime translator, consumed by
the editor preview (client) **and** publish/`package-builder` (server). Maps authoring `key`→`name`,
hoists `required`, `catalogCode`→catalog ref, resolves default-language labels (keeps the i18n payload
for locale switching), recurses into containers, and lowers expressions into the structured `showOn`.
Pure, deterministic, unit-tested.

### 1.3 Publish writes runtime shape; resolve validates
`package-builder` emits the recursive runtime `FormField[]`; `publish.applyForm` stores it verbatim;
`resolver.parseFields` validates against the runtime Zod (recursive schema) and throws on mismatch
(fail at publish/resolve, never silently at render).

### 1.4 Single `<Ga10Form>` component
```tsx
<Ga10Form
  formId | schema           // admin (fetch by id) XOR manual (direct) — dev-time error if both/neither
  initialValues
  onChange={(values, { isValid, isDirty }) => …}   // live emit, undebounced
  onSubmit={(values) => …}
  appearance={{ accent, surface, radius, fontFamily }}
  ref={ref}                 // imperative: submit(), reset(), validate(), getValues()
/>
```
- `formId` resolves via `useResolvedForm(id)` (TanStack Query, Suspense + states); no transform
  (publish already lowered).
- `onChange` via `useWatch`; imperative `ref` via `useImperativeHandle`; prefill helpers from URL
  query and from a record.
- `Ga10FormsRenderer` stays the internal engine; `<Ga10Form>` is the single public door. Existing
  consumers (beneficiaries, standalone token, portal, edit forms) migrate to it.

### 1.5 Per-form base theming
`appearance = { accent, surface, radius, fontFamily }` applied as CSS vars on a `.ga10-form-scope`
wrapper, persisted per form in a new `form_definition.appearance` JSON column, edited at form level in
the editor `StyleTab`. The manual path passes `appearance` directly.

### 1.6 Remap existing input types + DX
Remap the ~22 input types gallium already has to the new `FieldBase` shape; add missing validation
cases (required `consent`/`rating`, etc.). Provide **typed schema-authoring helpers** + examples/docs
for the manual path.

### 1.7 End-to-end test
Author → publish → resolve → mount `<Ga10Form formId>` → assert correct `name`/required/catalog/
labels and that structured `showOn` hides/validates. The regression net that does not exist today.

### Phase 1 "done"
The recursive zn45-aligned contract exists and validates; publish→render is identical to the manual
path for all existing types; `<Ga10Form>` has id/schema/onChange/onSubmit/appearance/ref + prefill;
structured `showOn` enforces; e2e green.

---

## Phase 2 — Containers, Wizard & Repeatables

The recursive **rendering + authoring** of the structural model.

### 2.1 Layout containers (render)
Render `row`, `column`, `accordion` (collapsible, `multiple`/progress), `tabs`, `title`, `message`,
recursively, honoring layout class strings. The renderer walks the tree; value fields register by
`name` regardless of nesting depth.

### 2.2 Wizard + steps
`wizard` renders a stepper (orientation/style), gates navigation, validates per step
(`validateOnNext`), supports back/jump navigation and an optional summary step. `<Ga10Form>` exposes
step state.

### 2.3 Repeatables (array + table)
`array` (vertical repeating group) and `table` (tabular rows) instantiate their inline `fields[]` row
schema N times: add/remove/sort rows, min/max, confirm-delete, numeration. Value shape = array of
row objects; validation recurses per row.

### 2.4 Authoring UX for nesting
- `StructureTree` becomes a real **tree** (nest fields under containers/steps, collapse groups).
- **Drag-and-drop** reorder + **drag into containers**; **multi-select bulk** ops (delete/move/
  duplicate); per-field **duplicate / copy config** (A3).
- **Reference-aware key rename** (A1): renaming a `name` rewrites every reference in other fields'
  `showOn`/`constraint`/`calculate` and clears the unknown-ref badge.

### Phase 2 "done"
Forms can nest containers arbitrarily, be multi-step, and contain repeatable array/table groups —
authored in a tree editor with DnD/bulk and safe renames — rendering identically via `<Ga10Form>`.

---

## Phase 3 — Security

(Field-key rules from Phase 1 reused.)
- **pivot-view SQL injection**: enforce field-key whitelist `^[a-z][a-z0-9_]*$` at the Zod layer;
  quote identifiers; parameterize values with `Prisma.sql`. Adversarial-key test.
- **`GET /amendments` authz**: add `enforce` (form scope) + move query into `amend.service`.
- **AI route rate-limiting**: per-user Redis limit mirroring `submit` + per-user daily token budget in
  `ai.service`.
- **Upload validation**: magic bytes (`file-type`) before `storage.put`; constrain `files/[fileId]`
  GET/DELETE to the `form-engine/uploads/` prefix + ownership.
- **Turnstile fail-closed** in prod; **profile-configs** bounded shape.

### Phase 3 "done"
No raw key interpolation; amendments authorized; AI throttled + budgeted; uploads magic-byte +
ownership scoped; turnstile fails closed; profile-configs bounded. Each with a test.

---

## Phase 4 — Cleanup & Correctness

- **Delete dead code**: `scoring.service`(+test), `classify-operation`, `ui/MasterDetail`, client
  `generateUid`, the no-op `dedup`/`promote` chains, duplicate Zod schemas + their inline twins, one
  of the two i18n label-editors.
- **Split god-files**: `CatalogPicker` (945), `DocsModal` (911), extract the CatalogPicker IIFE from
  `FormEngineEditor`.
- **Rebuild `responses/`** on TanStack Query (kill raw `fetch`, `refreshTick`, swallowed errors);
  loading/error/empty states; wire types from `@ga10/shared`; fix the keyless `<>`.
- **Perf/i18n**: `React.memo(FieldListRow)` + stable callbacks; translate hardcoded strings.
- **Correctness**: transactions on multi-writes (`snapshotForm`, `restoreVersion`, `deleteCatalog`,
  common-field propagation); invalidate redo stack on fresh edit; re-run cross-field in
  `amendResponse`; migrate `form_field_value` on key rename; fix office-scoped overrides.
- **UID** (greenfield): full 8-hex (32-bit) random, drop the checksum; transactional uniqueness for
  in-JSON field/option uids; remove the `collectUsedUids` full-table scan.

### Phase 4 "done"
Dead code gone; touched files focused; `responses/` on the data layer; memoized rows; multi-writes
transactional; correctness bugs fixed; UID 32-bit with enforced uniqueness.

---

## Phase 5 — Data lifecycle & analytics

- **Schema evolution** (C2): handle add/remove/type-change vs existing responses (pinned
  `schemaVersion` + forward-migration / read-time reconciliation), not just renames.
- **Idempotent publish** (C3): bump `version`/snapshot only when the package content actually changed
  (content hash) — stop unbounded `form_definition_version` growth.
- **Analytics-lite** (C4): add completion/abandonment rate + a simple trend on top of the (now-safe)
  pivot views. Funnel/cross-field pivots remain roadmap.
- **Response detail (read-only)** (C5): a per-response detail view, folded into the Phase 4
  `responses/` rebuild; editing stays via the existing amendment flow (no inline-edit duplication).

### Phase 5 "done"
Editing a published form is safe against old responses; re-publishing is idempotent; analytics shows
completion/abandonment + trend; responses have a read-only detail view.

---

## 4. Architecture, boundaries & interfaces

- **`FormField`** (recursive, zn45-aligned) is the single boundary contract between authoring,
  storage, and rendering.
- **`lowerSchema`** (in `@ga10/shared`) is the single authoring→runtime translator, shared by preview
  (client) and publish (server); imports neither side.
- **`<Ga10Form>`** is the single public render door; `Ga10FormsRenderer` is its internal engine; field
  components live in a `registry` keyed by `type`.
- **Structured `showOn`** (JSON, evaluated by an allowlisted evaluator — no `eval`) is the single
  conditional-logic model, reused for `required`/`disabled`.
- **TanStack Query** (`useFormEngine`, `useResolvedForm`) is the single client data path.

Each unit is independently testable: `lowerSchema` (pure), the `showOn` evaluator (pure), each field
renderer (per-type), the container/wizard/repeatable walkers, the services.

## 5. Data model changes

- `form_definition.fields`: stores the recursive runtime `FormField[]` (shape change; greenfield).
- `form_definition.appearance`: new JSON column for per-form base tokens (nullable).
- `form_response.schemaVersion`: used for schema-evolution reconciliation (Phase 5).
- UID value format → 32-bit random hex (greenfield). No new tables.

## 6. Testing strategy

- **Unit**: `lowerSchema` (every type + container recursion + expression lowering); `showOn`
  evaluator; each field renderer; recursive `buildResponseSchema`; wizard/array/table value shapes.
- **Service**: publish (emits valid recursive shape), resolver (validates), submit/amend (cross-field),
  pivot-view (adversarial keys), ai.service (budget), repositories (transactions, UID uniqueness),
  schema-evolution.
- **Integration/e2e**: author → publish → resolve → render (incl. nested containers, a wizard, an
  array); upload magic-byte rejection; amendments authz; AI rate-limit.
- Command: `pnpm --filter @ga10/web test -- src/components/form-engine src/components/forms`.

## 7. Risks & mitigations

- **Scope magnitude.** This is now a zn45-parity rebuild — large and multi-month. Mitigation: the
  recursive contract is designed once (Phase 1); everything else is *additive* renderers/capabilities;
  each phase and each field type ships independently. The writing-plans step decomposes aggressively.
- **Recursive contract correctness.** A wrong contract shape is expensive to change later. Mitigation:
  model it directly against the zn45 interface map (already captured) and lock it with the e2e +
  lowerSchema tests before building Phase 2 on top.
- **Migrating existing consumers to `<Ga10Form>`.** Mitigation: keep `Ga10FormsRenderer` internal so
  the swap is a thin wrapper, done incrementally.
- **Authoring UX for nesting/wizard is non-trivial.** Mitigation: Phase 2 is its own phase; the tree
  editor + DnD can land before wizard/repeatables.

## 8. Roadmap (later) & explicitly out of scope

**Roadmap — modeled in the contract now, built later (own cycle):**
- Exotic field renderers: `map`, `treeSelect`, `scanner`, `slider`, `autocomplete`, `masked-text`/
  `select-input`, `file-picker`, `selector`, `multiple-upload`, `editor`.
- Async + cross-field validator **execution**; dependent/cascade catalogs.
- Visual condition/logic builder, keyboard shortcuts, "jump to errors" panel (A4).
- Advanced theming (full token sets, density, per-field overrides); funnel/cross-field analytics.

**Explicitly declined (decision trail):**
- Accessibility pass (B4); submit webhooks/email/notifications (C1); PII/GDPR + anonymizer (C6);
  embedding SDK/iframe beyond the public token (D3); observability/metrics (E1); anti-spam beyond
  turnstile (E2). Revisit if priorities change.

## 9. Reference

The zn45 model map (field types, containers, wizard/steps, array/table, `show-on` dialects,
validators, catalogs) was captured from
`/home/abel/tutator-dev/zn45-libraries/zn45-common/projects/zn45-common/src/forms/zn45-forms-field.interface.ts`
and is the authority for the contract shape. zn45 is **Angular**; only its *model/contract* is reused
(reimplemented in React) — not its components.
