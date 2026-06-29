# AGENTS.md — apps/web/src/app/(dashboard)/admin/import

Unified Import v2 wizard. Single entry point for all bulk CSV/XLSX imports
(admin + address-book flows merged; catalog import follows in a later phase).

Backed by ADR-016 → `docs/project-intelligence/decisions/2026-06-05-unified-import-v2.md`.

## Layout

- `page.tsx` — RSC shell. Auth-gated, calls the service layer to render the wizard.
- `import-client.tsx` — `'use client'` thin wrapper that mounts `ImportWizard`.
- `history/` — batch-history route (`page.tsx` + `import-history-client.tsx`) and the `[batchId]/` detail page.
- `templates/` — saved-mapping management route (`page.tsx` + `import-templates-client.tsx`).
- `_components/` — Sub-components of the wizard.
  - `ImportWizard.tsx` — owns the 5-step state machine; the only component the wrapper imports.
  - `EncodingSelector.tsx` — `utf-8` / `latin1` / `windows-1252` picker (used at upload time).
  - `ImportDropzone.tsx` — file input + drag-drop; hands the file to the upload hook.
  - `ImportPreviewTable.tsx` — first-N-rows preview shown after upload.
  - `TemplatePicker.tsx` — picks a `data_import_template` to skip manual mapping.
  - `StrategySelector.tsx` — duplicate-handling picker (`skip` / `overwrite` / `merge` / `error`; `DuplicateStrategy` from shared).
  - `RowDiffCell.tsx` — diff cell rendered inside the preview/mapping tables.
  - `QualityReportPanel.tsx` — Feature B output (completeness, anomalies, type-coercion).
  - `ImportErrorPanel.tsx` — Feature C output (clustered error explanations + fix suggestions).
  - `ImportProgressBar.tsx` — ETA + progress for the execute job.

## 5-step wizard structure

| # | Step | Where it lives | What happens |
|---|---|---|---|
| 1 | `select` | `ImportWizard` (inline) | User picks the entity type from the registry. |
| 2 | `upload` | `ImportDropzone` + `EncodingSelector` | CSV/XLSX uploaded to MinIO; `data_import_batch` row created with `file_key_parent` (+ `file_key_child` for multi-level). First ~50 rows returned as preview. |
| 3 | `mapping` | `TemplatePicker` + `ImportPreviewTable` | User maps CSV columns → entity fields; optionally saves / loads a `data_import_template`. May also pick a previously-saved template to skip the manual step. |
| 4 | `preview` | `QualityReportPanel` + `ImportErrorPanel` + `RowDiffCell` | Dry-run validation: enqueues `data-import-validate`; renders Feature B / Feature C panels + diff cells. Repeats on re-map. |
| 5 | `done` | `ImportProgressBar` + rollback button | Enqueues `data-import-execute`; shows ETA + imported/updated/failed counts; exposes **rollback** (deletes rows by `import_batch_id`, replays `entity_version_log` in reverse). |

> The earlier `confirm` step is folded into `preview` (the dry-run loop) + `done` (the enqueue). The state-machine type in `@ga10/shared` is `WizardStep = 'select' | 'upload' | 'mapping' | 'preview' | 'done'`.

## Hooks (all in `apps/web/src/hooks/useImport*.ts`)

- `useImportWizard` — top-level state machine: holds the current step, the selected entity, the upload result, the active template, and the AI settings payload. Composes the other hooks.
- `useImportValidate` — `validateBatch` mutation + `getBatchDiff` / `getQualityReport` / `explainErrors` reads. The "re-map, re-validate" loop driver.
- `useImportExecution` — `confirmBatch` + `rollbackBatch` mutations. The `done` step subscribes to the returned `jobId` via WS.
- `useImportHistory` — `listBatches` query. The sidebar / history page consumer.
- `useImportTemplates` — `listTemplates` query + future save/delete mutations. The `TemplatePicker` consumer.
- `useImportQuality` — convenience read for the `QualityReportPanel`.
- `useImportErrorExplainer` — convenience read for the `ImportErrorPanel`.

All hooks are `'use client'`, all consume `@/lib/api/admin-import`, and all routing goes through TanStack Query (no ad-hoc `fetch` in components).

## API client

- `apps/web/src/lib/api/admin-import.ts` — typed wrapper around every Route Handler under `src/app/api/admin/import/`. Exports `getCsrfToken`, `call`, `ApiError` (re-exported from `./client`) plus the per-endpoint functions:
  - `listTables()`, `uploadBatch(input)`, `validateBatch(batchId, input)`, `confirmBatch(batchId, input)`, `getBatch(batchId)`, `getBatchDiff(batchId)`, `getQualityReport(batchId)`, `explainErrors(batchId)`, `rollbackBatch(batchId)`, `listBatches(filters)`, `listTemplates()`.
- Every function returns the typed DTOs from `@ga10/shared/schemas/import-registry` (`DataImportValidationReport`, `DataImportQualityReport`, `DataImportErrorExplanation`, etc.). **Do not redefine these types in client code** — re-import from shared.

## API surface (Route Handlers under `src/app/api/admin/import/`)

| Method + path | Used by hook | Notes |
|---|---|---|
| `GET /api/admin/import/tables` | `useImportWizard` (load) | Returns the entity registry. |
| `GET /api/admin/import/sample/[entityType]` | wizard (download) | Sample CSV download for the user to copy. |
| `POST /api/admin/import` | `useImportWizard` (upload) | Multipart upload; returns `batchId`, columns, preview rows, suggested mapping. |
| `POST /api/admin/import/[batchId]/validate` | `useImportValidate` | Enqueues `data-import-validate`. |
| `POST /api/admin/import/[batchId]/confirm` | `useImportExecution` | Enqueues `data-import-execute`. Returns `jobId`. |
| `GET /api/admin/import/[batchId]/diff` | `useImportValidate` (post-validate) | Per-row `diffJson` for the diff cell. |
| `GET /api/admin/import/[batchId]/quality` | `useImportQuality` | Quality report (Feature B). |
| `GET /api/admin/import/[batchId]/explain-errors` | `useImportErrorExplainer` | Error explanation clustering (Feature C). |
| `POST /api/admin/import/[batchId]/rollback` | `useImportExecution` | Restores pre-batch state from `entity_version_log`. |
| `GET /api/admin/import/history` | `useImportHistory` | Past batches for the current user/office. |
| `GET /api/admin/import/templates` | `useImportTemplates` | Saved mappings visible to the current user + shared-with-office. |
| `GET /api/admin/import/ai-usage` | (admin settings) | Per-batch AI cost telemetry. |

All endpoints enforce Casbin scope `data_import:<entityType>` at the entry point. CSRF token is required for every `POST`; the client reads it from the `ga10_csrf` cookie via `getCsrfToken()`.

## Conventions

- Sub-components live in `_components/`. The `ImportWizard` is the single export consumed by `import-client.tsx`; deeper sub-components are not re-exported.
- Never call Prisma from this folder; use the service layer (`apps/web/src/server/services/data-import-*.service.ts`).
- Never embed `useTranslations` keys without adding them to the matching `messages/<locale>/*` bundle. The wizard uses the `dashboardPages.adminImport` namespace.
- Rollback is a write path, not a delete-and-forget — the response is a `batchId` whose version-log replay must complete before the UI shows success.
- AI-feature toggles (header normalization, quality, error explanation, `optOutPii`) live on the batch's `DataImportAiSettings` payload and are sent to the server at upload time. The client never edits them after upload.

## Read first when editing

- `docs/project-intelligence/decisions/2026-06-05-unified-import-v2.md` (ADR-016) — the why.
- `packages/shared/src/schemas/import-registry.ts` — `IMPORT_PARENT_CHILD_PAIRS`, `DataImportAiSettings`, `DataImportQualityReport`, `DataImportErrorExplanation`, `WizardStep`.
- `apps/web/src/lib/api/admin-import.ts` — the typed client.
- `apps/web/src/server/AGENTS.md` and `apps/worker/AGENTS.md` — the server-side / worker counterparts.
- `.claude/rules/i18n.md` — every new visible string is a translation key.
