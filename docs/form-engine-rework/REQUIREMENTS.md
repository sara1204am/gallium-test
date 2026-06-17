# REQUIREMENTS.md — Form Engine Rework (Acceptance Criteria)

Numbered, objectively testable criteria extracted from the SPEC and our decisions. These define the
final verification (Phase 6, `verify.sh`). Each criterion notes how it is proven. "Auto" = covered by a
command in `verify.sh`; "Manual" = confirmed via the printed checklist.

---

**R1 — Convergence (the core fix).** Authoring a form in the admin, publishing it, resolving it, and
mounting it by **ID alone** via `<Ga10Form formId>` renders a fully working form whose field `name`s,
`required` flags, catalog references, and labels match what was authored — **identical to the
hand-written manual path**. *(Auto: `form-engine-convergence` e2e.)*

**R2 — Single recursive contract.** `@ga10/shared` exports one `type`-keyed recursive discriminated
union `FormField` that declares all ~35 zn45 types and nests containers via `fields: FormField[]`. A
recursive Zod schema validates it. *(Auto: `@ga10/shared` tests + typecheck.)*

**R3 — Single lowering function.** Exactly one `lowerSchema(elements, opts) → FormField[]` in
`@ga10/shared` is used by **both** the editor preview (client) and publish (server); the old
client-only `leafToFormField` is gone. It is pure and deterministic. *(Auto: `@ga10/shared` lowerSchema
unit tests covering every type + container recursion + expression lowering; `knip`/grep shows no
`leafToFormField`.)*

**R4 — Publish writes runtime shape; resolve validates.** `package-builder` emits the recursive runtime
`FormField[]`; `resolver.parseFields` validates against the runtime Zod and **throws** on mismatch
(never silently renders a bad form). *(Auto: resolver service test asserts throw-on-mismatch.)*

**R5 — Structured `showOn`, no `eval`.** Conditional logic is a structured JSON model (operators
`eq/neq/gt/gte/lt/lte/empty/present/startsWith/endsWith/contains` + recursive AND/OR), reused for
`required`/`disabled`, evaluated by an allowlisted evaluator. No `eval`/`Function` on expressions.
*(Auto: showOn-evaluator unit tests + grep for `eval(`.)*

**R6 — `<Ga10Form>` public API.** A single `<Ga10Form>` accepts `formId | schema` (XOR, dev error if
both/neither), `initialValues`, live undebounced `onChange(values,{isValid,isDirty})`,
`onSubmit(values)`, `appearance`, and an imperative `ref` exposing `submit/reset/validate/getValues`;
plus URL-query and record prefill helpers. *(Auto: component tests; Manual: API surface spot-check.)*

**R7 — Per-form theming.** `appearance={accent,surface,radius,fontFamily}` applies as CSS vars on a
`.ga10-form-scope` wrapper and persists in `form_definition.appearance` (nullable JSON column).
*(Auto: migration present + StyleTab/component test; Manual: visual spot-check.)*

**R8 — Existing input types remapped.** The ~22 existing input types render under the new `FieldBase`
shape with validation (incl. required `consent`/`rating`). Unimplemented declared types show an
"unsupported (coming soon)" placeholder, never a crash. *(Auto: forms component tests.)*

**R9 — Containers & wizard render recursively.** `row/column/accordion/tabs/title/message` nest
arbitrarily and a `wizard` renders a stepper with gated per-step validation and back/jump navigation;
value fields register by `name` at any depth. *(Auto: `form-engine-structural` e2e + component tests.)*

**R10 — Repeatables.** `array` and `table` instantiate their inline `fields[]` row schema with
add/remove/sort, min/max, confirm-delete, numeration; the emitted value is an array of row objects and
validation recurses per row. *(Auto: `form-engine-structural` e2e + `buildResponseSchema` test.)*

**R11 — Tree authoring with safe rename.** The authoring UI nests fields under containers/steps; a
field `name` rename rewrites every reference in other fields' `showOn`/`constraint`/`calculate`.
*(Auto: rename-propagation unit test. DnD/bulk are Manual if deferred per fallback — see DECISIONS.)*

**R12 — Security gaps closed.** (a) pivot-view rejects non-`^[a-z][a-z0-9_]*$` keys and uses
parameterized/quoted SQL; (b) `GET /amendments` enforces form-scope authz; (c) AI routes are
per-user rate-limited + daily-token-budgeted; (d) uploads are validated by magic bytes and scoped to
`form-engine/uploads/` + ownership; (e) Turnstile fails closed in production; (f) profile-configs uses a
bounded schema (no `z.record(z.any())`). *(Auto: `src/server` security tests + semgrep clean.)*

**R13 — Debt removed, multi-writes transactional, UID 32-bit.** Listed dead code is gone (`knip`
clean); god-files split; `responses/` runs on TanStack Query with loading/error/empty states;
multi-write operations are transactional; UID is 32-bit random hex with enforced uniqueness.
*(Auto: `knip` + transaction/UID-uniqueness tests + full web test.)*

**R14 — Data lifecycle.** Editing a published form is safe against existing responses (pinned
`form_response.schemaVersion` + reconciliation); re-publishing unchanged content is idempotent (no new
version row — content hash); analytics shows completion/abandonment + a trend; responses have a
read-only detail view. *(Auto: `src/server` lifecycle tests + response-detail component test.)*

**R15 — Zero-cost, config-only externalization.** The entire build and every phase verification pass
with `AI_MODE=mock`, `TURNSTILE_MODE=off`, and only local docker infra — **no paid service, no
external account, no code change** to switch to real services. *(Auto: `verify.sh` runs green under
mock env; Manual: confirm `.env` switch points are config-only per `env.formengine.example`.)*

---

### Repo-wide invariants (must hold throughout — checked by `verify.sh`)
- **I1** `pnpm -r typecheck` is green; no `any` without an `// AI: any allowed because …` comment.
- **I2** `biome check` passes on all touched files under `components/form-engine` and `components/forms`.
- **I3** No hardcoded user-visible strings in touched components (all via `useTranslations()`).
- **I4** `@ga10/shared` (incl. `lowerSchema`) imports neither `src/lib/*` (client) nor `src/server/*`.
