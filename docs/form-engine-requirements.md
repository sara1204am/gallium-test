# Form Engine — Consolidated Requirements (REQ-1 to REQ-37)

> **Audience:** Claude / orchestration agents tasked with implementing the Form Engine subsystem of Gallium.
> **Scope:** Single source of truth for the Form Engine rebuild. Supersedes any prior partial specs.
> **Status:** Approved (interactive discovery completed). Ready for orchestration into implementation phases.

---

## 0. Reading guide for the orchestrator

This document is organized in three layers:

1. **Architectural ground truth** (§1–§3): non-negotiable decisions about data model, render contract, security layers.
2. **Functional requirements** (§4): REQ-1 through REQ-37 with amendments. Each REQ has `Goal / Scope / Acceptance / Touches`.
3. **Execution plan** (§5): the four-phase ordering with dependencies (REQ-27).

**Cross-cutting rules** that bind every REQ:
- No DDL for dynamic data. All response data lives in `form_response.values` (JSONB) + `form_field_value` (auxiliary index).
- The renderer never fetches schema from the DB directly. It always receives a `FormField[]` from the resolver (RSC or HTTP).
- Two orthogonal authorization layers exist: **form access** (Casbin in resolver) and **response visibility** (`recordId` filter in repository). See §3.
- The form engine has a single catalog system: `catalog` + `catalog_item` + `catalog_dependency`. `form_engine_catalog` is eliminated by REQ-20.
- Authoring-side undo log = `form_engine_form_undo_log`. Runtime publish snapshots = `form_definition_version` (NEW). These are different tables with different purposes.
- `Tools > /forms` is the user-facing hub. `Admin > Form Engine` is the staff-facing builder.

---

## 1. Data model — non-negotiable

### 1.1 Storage strategy

```
form_response                (existing, augmented)
  ├── values         Json    canonical response payload (frozen at submit)
  ├── recordId       String? NEW — link to the entity the response is about (e.g. beneficiaryId)
  ├── recordModel    String? NEW — discriminator: 'beneficiary' | 'standalone' | ...
  ├── schemaVersion  Int?    NEW — pins the response to a form_definition_version
  ├── status         enum    'draft' | 'submitted'              (no approval workflow — out of scope)
  └── ...

form_field_value            NEW — auxiliary GIN-indexed table for Prisma filtering
  (recordId, formId, fieldKey, uid, code)

form_definition_version     NEW — runtime publish snapshot
  (formId, version, schema Json, catalogs Json, publishedAt)

beneficiary_form_assignment NEW
  (beneficiaryId, formDefinitionId, assignedAt, dueAt, completedAt, status)
```

### 1.2 Catalog unification (REQ-20)

- Single system: `catalog` + `catalog_item` + `catalog_dependency`.
- Add `scope: 'global' | 'project'` and `projectId String?` to `catalog`.
- `form_engine_catalog` is **eliminated**. Migration moves all rows into `catalog` with `scope='project'`.
- Inline `field.options[]` stays as JSON in the field definition (not migrated to catalog tables). The rule is: reusable across forms → catalog; one-off → inline.

### 1.3 Hybrid value encoding for select-like fields

Every selection stores `{ uid, code }`:
- `uid` — stable key (resilient to catalog renames).
- `code` — human-readable fallback for legacy/exports/print mode.

### 1.4 Schema evolution (REQ-23)

- `LeafField` and `FieldOption` carry `deprecated: boolean`, `deprecatedAt?`, `deprecatedReason?`.
- Publish service classifies every diff as **safe** / **forward-only** / **unsafe** via `classifyOperation()`.
- Unsafe operations require a migration wizard.
- New captures always use the latest published version. Version pinning applies only to **reading historical responses**.

### 1.5 PDF settings per form (REQ-24)

- `form_engine_workbench_form.pdfSettings Json?` holds `{ logoPath, headerTitle?, footerNote?, pageSize?, orientation? }`.
- Logos are static files in `/public/logos/`. No MinIO.
- Fonts in `/public/fonts/` (Noto Sans + Noto Sans Arabic for RTL).

---

## 2. Render contract — non-negotiable

### 2.1 Field component contract (REQ-14, REQ-16, REQ-22)

Every field type (built-in or plugin) exposes **two components**:

```ts
{
  component:     React.FC<FieldComponentProps>;  // interactive   (form mode)
  viewComponent: React.FC<FieldComponentProps>;  // read-only     (view/card/table/print/summary)
}
```

Six render modes:

| Mode      | Purpose                              | Wrapper        |
|-----------|--------------------------------------|----------------|
| `form`    | Capture / edit                       | `component`    |
| `view`    | Detail page, single record           | `viewComponent`|
| `card`    | Compact card list                    | `viewComponent`|
| `table`   | Row cell in tabular listings         | `viewComponent`|
| `print`   | PDF / browser print                  | `viewComponent`|
| `summary` | AI-driven natural-language summary   | `viewComponent`|

A `Dropdown disabled` is **not** an acceptable view mode. The view component must render as plain semantic HTML driven by PrimeReact tokens.

### 2.2 Resolver (REQ-2, amended)

```
GET /api/form-engine/resolve/[formId]?recordId=&recordModel=
  → { schema, catalogs, columns, i18n, initialValues }
```

- Single round-trip. RSC equivalent exists for server components.
- `initialValues` is returned **only when `recordId` is provided**.
- Casbin enforcement happens here (form access layer). 403 if denied.

### 2.3 Theming bridge (REQ-22)

- `globals.css` bridges PrimeReact internal CSS vars to Gallium tokens:
  `--primary-color → var(--color-primary)`, `--surface-* → var(--color-surface-*)`, etc.
- Theme: `lara-light-blue` (kept).
- The legacy `field-styles.ts` inline-style system is **deleted** after REQ-22 migration.

### 2.4 Dual-app field typing

- `FormField` (`packages/shared/src/types/forms.ts`) — renderer world. Used by `Ga10FormsRenderer` and the Developer Kit.
- `LeafField` (`packages/shared/src/types/form-engine.ts`) — authoring world. Used by the workbench editor.
- The resolver bridges them. The Dev Kit exports `FormField[]` exclusively.

---

## 3. Security and observability — non-negotiable

### 3.1 Two orthogonal authorization layers

| Layer | Question | Where enforced |
|-------|----------|---------------|
| Form access | Can this user access this form? | Casbin policy `form:<scope>:<action>` in the resolver |
| Response visibility | Can this user see this specific response? | `recordId` filter in repository methods |

Casbin policies added:
- `form:beneficiary:*` — staff acting on beneficiary forms.
- `form:self:assigned` — portal beneficiary viewing their own assignments.

### 3.2 Submit endpoint hardening (REQ-9, amended)

- **Server-side re-validation**: `POST /api/form-engine/submit` re-runs the full Zod schema + cross-field rules. 422 with field errors on failure. Client-side validation is **not trusted**.
- **Rate limiting**: Redis middleware applied to all submit endpoints, including public-form endpoints.
- **CAPTCHA**: hCaptcha or Cloudflare Turnstile gate for public forms (REQ-26 standalone forms). Configurable per form.
- **Domain events**: every submit / publish / approve / reject writes to `unified_application_log` with `module='form-engine'`, `action='<verb>'`, structured metadata.

### 3.3 GDPR & retention (REQ-9, amended)

- `retention_policy` extended to cover `form_response`.
- Anonymizer job (already in worker) extended to scrub `form_response.values` when a beneficiary is anonymized.
- Audit trail in `anonymizer_log`.

---

## 4. Functional requirements

> **Conventions:** Each REQ states **Goal**, **Scope**, **Acceptance**, **Touches**. Amendments folded inline.
> Numbers REQ-32 and REQ-34 were intentionally cancelled and are listed as such for traceability.

### REQ-1 — Table column definitions

- **Goal:** Declarative `TableColumnDef[]` per form, projected from `form_response.values` for list/table views.
- **Scope:** Editor UI to declare columns (`fieldKey`, `header`, `width`, `align`, `formatter`, `sensitive`, `searchable`, `derived`).
- **Distinctions:**
  - Calculated field (REQ-15) — frozen at submit, lives in `form_response.values`.
  - Derived column (REQ-1) — computed at query time (e.g. `age = today() - dob`), **never stored**.
- **`searchable: true`** marks a column as eligible for full-text search (REQ-19).
- **Acceptance:** Editor saves columns; renderer reads them in table/card modes; GIN + tsvector indexes exist on the columns marked accordingly.
- **Touches:** `TableColumnsPanel.tsx`, schema migration, renderer table/card modes.

### REQ-2 — Resolver (single round-trip schema fetch)

- **Goal:** One endpoint / RSC call returns everything the renderer needs.
- **Scope:** `GET /api/form-engine/resolve/[formId]?recordId=&recordModel=` → `{ schema, catalogs, columns, i18n, initialValues }`.
- **Amended:** Returns `initialValues` when `recordId` is passed. Casbin enforcement here.
- **Preview note:** Preview mode in the editor uses **fictitious generated data**, not real beneficiary data.
- **Acceptance:** Resolver returns 200 with payload; 403 when Casbin denies; sub-100ms p50 for cached forms.
- **Touches:** `apps/web/src/app/api/form-engine/resolve/[formId]/route.ts`, `acl.ts`, repo.

### REQ-3 — i18n at form level

- **Goal:** Form-level translations (form title, section headers, UI chrome) loaded with the schema.
- **Scope:** Resolver returns `i18n: Record<locale, …>`. next-intl handles UI chrome.
- **Acceptance:** Switching locale re-renders without refetching schema.
- **Note:** Field-level translations live in REQ-33.

### REQ-4 — Field validation rules (Zod-backed)

- **Goal:** Declarative validation per field (required, regex, min/max, custom).
- **Scope:** Editor UI; Zod schema generation; renderer wires errors to fields.
- **Acceptance:** Client + server (REQ-9) validation produce identical error shapes.

### REQ-5 — Conditional visibility

- **Goal:** Show/hide fields based on other fields' values.
- **Scope:** Condition expressions (formula.js subset) attached to `LeafField.visibleIf`.
- **Acceptance:** Renderer hides fields without unmounting; hidden fields are omitted from submit payload.

### REQ-6 — Repeating groups

- **Goal:** Arrays of sub-records inside a single response.
- **Scope:** Dual storage strategy, configurable per group:
  - JSONB array in `form_response.values` (default).
  - FK rows in a child table (when explicit `storage: 'relational'`).
- **Acceptance:** Add/remove/reorder rows; nested validation; both storage modes round-trip correctly.

### REQ-7 — AI in the editor *(amended)*

- **Goal:** AI capabilities surfaced inside the form engine. **Never auto-fires.** Only on explicit user action.
- **Scope:**
  - **Editor side (existing):** AI suggest fields, AI validate schema, AI generate from prompt.
  - **Renderer side (NEW):**
    - **AI Autofill** — button on the form opening that pre-fills fields from the beneficiary's existing profile/responses. User confirms before persisting.
    - **AI Summary** — generates a natural-language summary of a completed response. Surfaced in `view` and `summary` modes.
- **Acceptance:** Every AI call routes through `ai_capability` registry; logged to `ai_prompt_log` with `surface='web'`; gated by Casbin and per-office budgets.
- **Touches:** Editor toolbar, renderer toolbar, `ai_capability` registry entries.

### REQ-8 — Conditional logic & field piping *(amended)*

- **Goal:** Cross-field dynamic behavior beyond simple visibility.
- **Scope:**
  - Section-level skip logic (hide entire blocks).
  - **Field piping (NEW):** `{{field.key}}` interpolation in labels, help text, and section intros. Resolved live by the renderer.
- **Acceptance:** Piping handles missing values gracefully (renders empty, never undefined); editor shows a piping picker.

### REQ-9 — Security, ACL & observability *(amended, multi-concern)*

- **Goal:** Hardened submit path and full audit footprint.
- **Scope:**
  - Casbin enforcement at the resolver (form access layer).
  - **Server-side re-validation** in submit endpoint with same Zod schema.
  - **Redis rate limiting** on all submit endpoints.
  - **CAPTCHA** (hCaptcha / Turnstile) for public forms, configurable per form.
  - **Domain events** to `unified_application_log` on submit / publish / approve / reject / schema_published.
  - **Retention policy** extended to `form_response`.
  - **Anonymizer job** extended to scrub `form_response.values` when a beneficiary is anonymized.
- **Acceptance:** Bypass attempts return 422/429/403; audit log shows every form-engine action; retention jobs sweep stale responses.

### REQ-10 — Form access tokens (public forms)

- **Goal:** Anonymous public submission via shareable link.
- **Scope:** Reuse existing `form_standalone` + `form_access_token` + `form_placement` infra.
- **Acceptance:** Token issuance, expiration, scope to single form; combined with REQ-9 protections (CAPTCHA, rate limit).

### REQ-11 — XLSForm import/export *(amended)*

- **Goal:** Round-trip with the ODK/KoboToolbox XLSForm format.
- **Scope:** Import + export. **Now covers:**
  - `deprecated` fields and options.
  - `calculated` columns (REQ-15) round-tripped via XLSForm `calculation` column.
  - Repeating groups.
- **Acceptance:** Sample XLSForm files import → export → re-import without semantic drift.

### REQ-12 — Form versioning & undo log

- **Goal:** Authoring-side undo and version history.
- **Scope:** `form_engine_form_version` (existing) + `form_engine_form_undo_log` (existing). UI for diff & rollback in editor.
- **Acceptance:** Author can revert to any prior authoring snapshot.

### REQ-13 — Catalogs (selection options) *(amended)*

- **Goal:** Selection options sourced from catalogs.
- **Scope:** `select`, `multiselect`, `radio`, `checkbox` reference catalog or hold inline options.
- **Rule:** Inline `field.options[]` stays in JSON; shared catalogs go to `catalog/catalog_item` (REQ-20).
- **Acceptance:** Editor toggles between inline and catalog source; renderer resolves either uniformly into `ResolvedOption[]`.

### REQ-14 — Six render modes

- **Goal:** Unified API across `form` / `view` / `card` / `table` / `print` / `summary`.
- **Scope:** Renderer accepts a `mode` prop; each field exposes a `viewComponent` for non-form modes (mandatory).
- **Acceptance:** A single field implementation behaves correctly in all six modes without ad-hoc CSS hacks.

### REQ-15 — Calculated fields & cross-field validation *(amended)*

- **Goal:** Computed values frozen at submit + cross-field validation rules.
- **Scope:**
  - **Calculated:** formula.js expressions over other fields. Result stored in `form_response.values` at submit.
  - **Cross-field validation (NEW):** formula expressions producing boolean; error message attached to a target field. Examples: `endDate >= startDate`, `sum(items) == total`, `requiredIf(other == 'yes')`.
- **Distinction from REQ-1:** Calculated values are persisted. Derived columns (REQ-1) are query-time.
- **Acceptance:** Editor builds and previews formulas; renderer evaluates on change; server re-evaluates at submit.

### REQ-16 — Plugin API for custom field types

- **Goal:** Internal monorepo developers can add a new field type without touching the form engine core.
- **Scope:** `apps/web/form-engine.config.ts` registers plugins. Each plugin provides:
  - `component`, `viewComponent` (mandatory),
  - Zod schema for its config,
  - Optional XLSForm mapping (REQ-11).
- **Acceptance:** A sample plugin (e.g. `signature`) registers and works in all six render modes.

### REQ-17 — Field detail panel

- **Goal:** Right-hand panel in the editor with grouped tabs (Basic, Validation, Display, Advanced, PDF).
- **Scope:** PrimeReact `Accordion`/`TabView`. PDF tab added per REQ-24.

### REQ-18 — Workbench navigation

- **Goal:** Three-panel layout: Tree (left) / Canvas (center) / Detail (right). Resizable splitters, collapsible sides.
- **Scope:** `WorkbenchClient.tsx`. Persist layout in `user_browser_preset`.

### REQ-19 — Response browser *(amended)*

- **Goal:** Staff-facing UI to browse, filter, and analyze form responses.
- **Scope:**
  - Tabular browser with column filters using `TableColumnDef`.
  - **Full-text search (NEW)** over fields marked `searchable: true` (tsvector index).
  - **Analytics tab (NEW):** per-form aggregate statistics — total responses, drafts vs submitted, option distribution per select field, avg/min/max for numeric fields.
  - **Report Designer integration (NEW):** `form_response` exposed as a datasource for the existing Report Designer's Query Builder (no SQL needed).
- **Out of scope:** Temporal trend charts, side-by-side response comparison.
- **Touches:** New routes under `Admin > Form Engine > Responses`; `report_template` query builder extensions.

### REQ-20 — Catalog system unification

- **Goal:** Eliminate `form_engine_catalog`. Single catalog system across the platform.
- **Scope:**
  - Migration: move all `form_engine_catalog` rows into `catalog` with `scope='project'`, `projectId=...`.
  - Publish pipeline no longer pushes catalogs.
  - Editor's `CatalogEditor` becomes a thin wrapper over the global catalog API.
- **Acceptance:** No code path references `form_engine_catalog`; existing data migrated 1:1.
- **Note:** G1 (used-as badge) is **cancelled** by this REQ.

### REQ-21 — Per-form Casbin scope

- **Goal:** A form inherits a Casbin scope (`form.casbinScope`) from its parent resource (project, service).
- **Scope:** Resolver checks `(user, form.casbinScope, action)` before returning the schema.
- **Acceptance:** Forms in restricted projects 403 for unauthorized users.

### REQ-22 — Migrate `Ga10Forms*` to PrimeReact *(amended)*

- **Goal:** Replace 14 of the 15 custom field components with PrimeReact equivalents. Signature stays custom.
- **Scope:**
  - Each migrated field exposes `component` + `viewComponent`.
  - Theming bridge in `globals.css` (PrimeReact vars → Gallium tokens).
  - Delete `field-styles.ts`.
  - **Help text supports Markdown (NEW):** basic subset (bold, lists, links) parsed by `marked` or `remark`.
- **Acceptance:** All 14 fields render identically across all six modes with the bridged theme. No regression in keyboard/screen-reader behavior (REQ-30).

### REQ-23 — Schema evolution & response history *(amended)*

- **Goal:** Safe schema changes; ability to read historical responses; ability to edit existing responses when compatible.
- **Scope:**
  - `classifyOperation` → safe / forward-only / unsafe.
  - `deprecated` flag on `LeafField` and `FieldOption`. Migration wizard for unsafe type changes.
  - `form_definition_version` table snapshots schema at publish.
  - `form_response.schemaVersion` pins a response to its definition.
  - **Edit existing responses (NEW):** if `schemaVersion` is compatible with the latest published version, the response can be re-opened in edit mode. Submitting creates a new revision.
  - **Draft auto-save (NEW):** `PATCH /api/form-engine/draft/[formId]` saves the partial state every N seconds. Stored as `form_response` with `status='draft'`.
- **Acceptance:** Historical responses render correctly with their pinned schema. Deprecated options render with a "deprecated" badge in view/print modes (this includes options removed from active catalogs).

### REQ-24 — PDF export

- **Goal:** Per-form configurable PDF export, identical UX in client and server.
- **Scope:**
  - `@react-pdf/renderer` components (same in browser + worker).
  - `react-to-print` for browser print dialog.
  - Route handler `GET /api/form-engine/pdf/[responseId]`.
  - Worker fallback via existing `report-pdf` BullMQ queue + Puppeteer.
  - `form_engine_workbench_form.pdfSettings Json?` holds `{ logoPath, headerTitle, footerNote, pageSize, orientation }`.
  - Logos: static files in `/public/logos/`. Fonts: `/public/fonts/` (Noto Sans + Noto Sans Arabic).
- **Acceptance:** A response can be downloaded as a styled PDF with the form's configured branding; RTL renders correctly.

### REQ-25 — Developer Kit (ZIP export)

- **Goal:** Internal monorepo developers can embed a form into another app surface without depending on the form engine runtime.
- **Scope:**
  - `GET /api/form-engine/export-dev-kit/[workbenchFormId]` returns a ZIP (`fflate`) containing:
    - `schema.ts` — typed `FormField[]` with UIDs + a `FORM_VERSION` constant for stale detection.
    - Drop-in components for each render mode.
    - TanStack Query hooks.
    - Custom field template.
    - README with embed instructions.
- **Acceptance:** Generated kit compiles standalone; comparing `FORM_VERSION` against the live API surfaces staleness.

### REQ-26 — Beneficiary integration *(amended)*

- **Goal:** End-to-end integration between beneficiaries and the form engine.
- **Scope:**
  - `beneficiary_form_assignment` table.
  - `form_response.recordId / recordModel` link to a beneficiary.
  - `Beneficiary` profile gains a Forms tab with dynamic columns (REQ-1) from assigned/completed forms.
  - **Two Casbin layers** documented explicitly:
    - L1 — Form access (`form:beneficiary:*` for staff, enforced in resolver).
    - L2 — Response visibility (`form:self:assigned` for the portal beneficiary, enforced by `recordId` filter in repos).
  - **`consent` field type (NEW):** GDPR checkbox with configurable legal text. On accept, writes to `subject_consent_acceptance`. Required for forms with `containsSensitiveData=true`.
- **Out of scope:** Form expiry/locking, status machine (draft→approved approval workflow), DMS attachment from response context.

### REQ-27 — Implementation phases

- **Goal:** Ordered rollout that respects dependencies.
- **Phases:**
  1. **Foundation:** REQ-22 (PrimeReact), REQ-23 (schema evolution + draft auto-save), REQ-20 (catalog unification), REQ-3 (i18n form level).
  2. **Core:** REQ-2 (resolver), REQ-14 (modes), REQ-26 (beneficiary), REQ-16 (plugin API), REQ-9 (security), REQ-21 (Casbin scope), REQ-33 (field translations), REQ-31 (cascading select).
  3. **Capabilities:** REQ-24 (PDF), REQ-25 (Dev Kit), REQ-18 (workbench nav), REQ-15 (calculated + cross-field), REQ-35 (scoring + rating), REQ-37 (matrix), REQ-8 (conditional + piping), REQ-7 (AI in renderer).
  4. **Distribution:** REQ-19 (analytics + Report Designer integration), REQ-6 (repeating groups), REQ-10 (public forms), REQ-11 (XLSForm complete), REQ-36 (webhooks), REQ-28 (notifications), REQ-29 (templates), REQ-30 (a11y + tests).

### REQ-28 — Assignment notifications

- **Goal:** Inform beneficiaries when a form is assigned and when it nears its due date.
- **Scope:**
  - On `beneficiary_form_assignment` insert: emit in-app `notification` + email.
  - Daily scheduler job: surface reminders for assignments nearing `dueAt`.
- **Acceptance:** Notifications use the existing `notification` model; templates are i18n-aware.

### REQ-29 — Form template library

- **Goal:** Catalog of reusable form templates (standard assessment, intake form, etc.).
- **Scope:**
  - New tables `form_template` + `form_template_category`.
  - Admin UI under `Admin > Form Engine > Templates`.
  - "Create from template" action in the workbench seeds a new form from a template.
- **Acceptance:** Editing a form created from a template does not propagate back to the template.

### REQ-30 — Accessibility & automated testing

- **Goal:** WCAG 2.1 AA conformance + automated guardrails.
- **Scope:**
  - All 14 PrimeReact fields verified for keyboard, screen reader, and color contrast in all six modes.
  - Assignment modal (REQ-26) and editor canvas (REQ-18) audited.
  - **Playwright E2E (NEW):** end-to-end scenarios — editor → publish → submit → view in `view` / `card` / `table` / `print` modes.
  - **Vitest + RTL (NEW):** unit tests per migrated field (`render`, validation, view mode, print mode).
- **Acceptance:** axe-core has zero criticals on the editor and the renderer; CI blocks regressions; coverage ≥ 80% on `apps/web/src/components/forms/fields/`.

### REQ-31 — Cascading select

- **Goal:** Selection in one field filters options in another.
- **Scope:**
  - Field gains `dependsOn: { field, via: catalogDependencyId }`.
  - Resolver computes the option subset using `catalog_dependency`.
  - Editor UI to wire dependency.
- **Acceptance:** Country → Region → City cascade works without N+1 queries.

### REQ-32 — *(cancelled — out of scope)*

> Response approval workflow (draft → submitted → under_review → approved/rejected). Decided out of scope.

### REQ-33 — Field-level translations

- **Goal:** Translate per-field content (label, placeholder, help text, validation messages) per locale.
- **Scope:**
  - `LeafField.translations: Record<locale, { label?, placeholder?, helpText?, validationMessages? }>`.
  - Resolver injects the active locale's strings before returning the schema.
  - Editor UI: per-field translation drawer with the active locale list.
- **Distinction from REQ-3:** REQ-3 is form-level UI chrome via next-intl; REQ-33 is per-field content stored in the form JSON.
- **Acceptance:** A form authored in `es` displays correctly in `en` when the user switches locale, without redeploys.

### REQ-34 — *(cancelled — out of scope)*

> File upload field type. Decided out of scope; DMS infrastructure is not wired into the form runtime.

### REQ-35 — Scoring system + rating field

- **Goal:** Weighted scoring for assessments, with configurable risk-level bands.
- **Scope:**
  - Each option (`select`, `radio`, `checkbox`, `rating`) carries an optional `score: number`.
  - Form-level `scoring` config: aggregation rule + risk bands (e.g. `0–30 red`, `31–60 yellow`, `61–100 green`).
  - Total score and band persisted in `form_response.values.__score`.
  - **`rating` field type (NEW):** UI variants — stars (1–5), NPS (0–10), slider (0–100).
- **Acceptance:** A configured assessment yields the expected band on a known input; band is visible in view/print modes.

### REQ-36 — Webhooks on submit

- **Goal:** Push response payloads to external systems.
- **Scope:**
  - Per-form configurable list of webhook URLs (with optional HMAC secret).
  - On submit, BullMQ worker dispatches a POST with a sanitized payload (no secrets, no Casbin-restricted fields).
  - Retry policy with exponential backoff; delivery log per webhook.
- **Acceptance:** A configured webhook receives the payload within seconds of submit; failures retry and surface in the admin UI.

### REQ-37 — Matrix / grid field

- **Goal:** Table-shaped questions: rows = sub-questions, columns = shared options.
- **Scope:**
  - New field type `matrix`. Configurable rows + columns. Single or multi-select per row.
  - Stored in `form_response.values` as a `Record<rowKey, optionUid | optionUid[]>`.
  - All six render modes supported.
  - Compatible with REQ-35 scoring (each cell selection contributes its score).
- **Acceptance:** A Likert-style assessment renders, validates, scores, and prints correctly.

---

## 5. Execution plan (REQ-27 in tabular form)

| Phase | REQs                                                                                  | Exit criteria |
|-------|---------------------------------------------------------------------------------------|---------------|
| 1     | REQ-22, REQ-23, REQ-20, REQ-3                                                         | New theming live; schema evolution + draft autosave deployed; catalog unification migration complete; form-level i18n working. |
| 2     | REQ-2, REQ-14, REQ-26, REQ-16, REQ-9, REQ-21, REQ-33, REQ-31                          | Resolver returns schema + initialValues; six modes wired; beneficiary integration end-to-end; plugin API documented; hardened submit. |
| 3     | REQ-24, REQ-25, REQ-18, REQ-15, REQ-35, REQ-37, REQ-8, REQ-7                          | PDF export production-ready; Dev Kit ZIP downloadable; workbench layout finalized; scoring + matrix + piping shipped; AI autofill/summary GA. |
| 4     | REQ-19, REQ-6, REQ-10, REQ-11, REQ-36, REQ-28, REQ-29, REQ-30                         | Analytics + Report Designer integration; repeating groups; public forms; full XLSForm round-trip; webhooks; notifications; templates; a11y + CI tests green. |

---

## 6. Touch points — index by file

| Path                                                                                  | REQs that touch it |
|---------------------------------------------------------------------------------------|--------------------|
| `apps/web/prisma/schema.prisma`                                                       | 1, 20, 23, 26, 29, 35, 36 |
| `apps/web/src/app/api/form-engine/resolve/[formId]/route.ts`                          | 2, 21, 26, 33 |
| `apps/web/src/app/api/form-engine/submit/route.ts`                                    | 9, 15, 23, 36 |
| `apps/web/src/app/api/form-engine/draft/[formId]/route.ts` *(new)*                    | 23 |
| `apps/web/src/app/api/form-engine/pdf/[responseId]/route.ts` *(new)*                  | 24 |
| `apps/web/src/app/api/form-engine/export-dev-kit/[workbenchFormId]/route.ts` *(new)*  | 25 |
| `apps/web/src/components/form-engine/editor/FormEngineEditor.tsx`                     | 17, 18, 22 |
| `apps/web/src/components/form-engine/editor/TableColumnsPanel.tsx`                    | 1, 19 |
| `apps/web/src/components/form-engine/field-detail/FieldDetailPanel.tsx`               | 4, 5, 8, 15, 17, 24, 33, 35 |
| `apps/web/src/components/form-engine/catalogs/CatalogEditor.tsx`                      | 20 |
| `apps/web/src/components/forms/Ga10FormsRenderer.tsx`                                 | 2, 14, 22 |
| `apps/web/src/components/forms/fields/*`                                              | 14, 22, 30, 35, 37 |
| `apps/web/src/components/forms/registry.ts`                                           | 16 |
| `apps/web/form-engine.config.ts` *(new)*                                              | 16 |
| `apps/web/src/server/services/form.service.ts`                                        | 9, 15, 23, 26, 36 |
| `apps/web/src/server/services/publish.service.ts`                                     | 11, 20, 23 |
| `apps/web/src/server/services/beneficiary.service.ts`                                 | 26, 28 |
| `apps/web/src/server/auth/acl.ts`                                                     | 9, 21, 26 |
| `apps/web/src/app/(dashboard)/beneficiaries/`                                         | 26 |
| `apps/web/src/app/globals.css`                                                        | 22 |
| `packages/shared/src/types/form-engine.ts`                                            | 23, 33, 35 |
| `packages/shared/src/types/forms.ts`                                                  | 14, 25 |
| `apps/worker/`                                                                        | 24, 28, 36 |

---

## 7. Glossary (form-engine local)

| Term | Meaning |
|------|---------|
| **Authoring world** | The editor side — `LeafField`, `form_engine_*` tables, undo log. |
| **Renderer world** | The runtime side — `FormField[]`, `Ga10FormsRenderer`, response capture. |
| **Resolver** | The bridge that converts authoring → renderer, enforces ACL, returns the bundle to the client. |
| **Render mode** | One of `form` / `view` / `card` / `table` / `print` / `summary`. |
| **Frozen value** | A value stored in `form_response.values` that does not recompute (calculated field, score). |
| **Derived column** | A `TableColumnDef` value computed at query time, never stored. |
| **Form access (L1)** | Casbin check at the resolver: can the user open this form at all? |
| **Response visibility (L2)** | Repo-level `recordId` filter: can the user see this specific response? |
| **Hybrid value** | The `{ uid, code }` storage shape for select-like fields — uid is canonical, code is fallback. |
| **Safe / forward-only / unsafe** | The three classes of schema diffs in REQ-23. |
| **FORM_VERSION** | A constant in the Dev Kit's `schema.ts` used by client apps to detect schema drift against the live form. |

---

## 8. Anti-goals (explicit non-requirements)

- No multi-step wizard rendering mode.
- No per-field Casbin permissions (form-level only).
- No audit trail for individual field edits inside a draft.
- No real-time multi-user collaborative editing of forms.
- No file upload as a form field type *(REQ-34 cancelled)*.
- No response approval workflow *(REQ-32 cancelled)*.
- No form expiry / locking after `dueAt`.
- No html2canvas anywhere in the stack.
- No DDL for dynamic data. No `ALTER TABLE` driven by form changes.
- No `prisma migrate reset` to resolve schema drift during development.

---

**End of document.** This is the single source of truth Claude should consult when orchestrating the Form Engine implementation. Any deviation must be reflected back into this file in the same change set.


---

ya se hicieron los desarrollos, pero se tiene q evaluar:
- el editor de catalogos no es como deberia ser, se ve mal, en si se deberia tener las mismas facilidades q el editor general de catalogos principal:
  - listar catalogos del sistema
  - personalizar catalogos para todos los idiomas posibles