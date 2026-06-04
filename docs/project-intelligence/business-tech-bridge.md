# Business ↔ Tech Bridge

> How each business concept maps to concrete code: Prisma models, repos, services, transports, and worker jobs.

Use this when a feature request says "do something with X" and you need to know *where X lives* across the stack.

## Concept → implementation table

| Business concept | Prisma model(s) | Server-side code | Client-side / UI | Background work |
|---|---|---|---|---|
| **Staff user** | `user`, `passkey_credential`, `passkey_challenge`, `passkey_recovery_request`, `user_invitation`, `user_login_log` | `src/server/auth/`, `src/server/repositories/user.ts` | `src/app/(dashboard)/users/`, `src/components/users/`, `src/context/AuthContext` | — |
| **Office** | `office`, `user_office`, `office_ai_settings` | `src/server/repositories/office.ts`, `src/server/auth/casbin` | `src/app/(dashboard)/offices/`, `src/components/offices/` | — |
| **Role / ACL** | `role`, `role_mapping`, `casbin_rule` | `src/server/auth/casbin/*` (loaded into memory at boot) | gated checks via context | Redis pub/sub `acl:reload` → in-process reload |
| **Beneficiary** | `beneficiary`, `entity_version_log`, `search_index` | `src/server/repositories/beneficiary.ts`, embeddings via `src/server/ai/` | `src/app/(dashboard)/beneficiaries/`, `src/lib/db/` (Dexie cache), `dataRepository.getMany('beneficiary', ...)` | Embedding generation + sync conflict resolution |
| **Person account** | `person_account`, `person_account_magic_link`, `person_account_otp` | `src/server/auth/person/*` | `src/app/(portal)/*` (portal pages) | Magic-link mailer job |
| **Form (legacy)** | `form_definition`, `form_definition_h`, `form_field_config`, `form_field_override`, `form_relation`, `form_response`, `form_marketplace`, `form_assignment` | `src/server/repositories/form-*.ts` | `src/app/(dashboard)/forms/`, `src/components/forms/`, `@modal/` intercepting routes | — |
| **Form Engine** | `form_engine_project`, `form_engine_component`, `form_engine_service`, `form_engine_workbench_form`, `form_engine_form_version`, `form_engine_catalog`, `form_schema_draft` | `src/server/services/form-engine/` | `src/components/form-engine/`, `src/app/(dashboard)/admin/form-engine/` | XLSX import/export, schema-draft apply/revert |
| **Standalone form** | `form_standalone`, `form_placement`, `form_page`, `form_access_token` | `src/server/repositories/form-standalone.ts` | `src/app/(portal)/`, `src/app/f/[slug]/` | — |
| **DMS document** | `dms`, `dms_def`, `dms_log`, `dms_chunk` | `src/server/storage/` (MinIO presigned URLs), `src/server/scan/` (ClamAV) | `src/app/(dashboard)/dms/`, `src/components/dms/`, OPFS via Web Worker when offline | OCR, Whisper, parse-document, virus scan, chunk + embed (BullMQ jobs) |
| **Catalog** | `catalog`, `catalog_item`, `catalog_dependency` | `src/server/repositories/catalog.ts` | `src/app/(dashboard)/catalogs/`, `src/lib/catalog/` (client cache) | — |
| **Address book** | `address_book`, `address_book_relationship`, `address_book_saved_search`, `comms_log` | `src/server/repositories/address-book.ts`, enrichment via `src/server/ai/` | `src/app/(dashboard)/address-book/`, `src/components/address-book/` | Enrichment, dedup via embeddings |
| **Report template / designer** | `report_template_v2`, `report_template_version`, `generated_report`, `custom_query_definition` | `src/server/reports/` (`engine/`, `formula/`, `queries/`, `pki/`), `src/server/services/report-import.service.ts` | `src/app/(dashboard)/reports/`, `src/components/reports/` (`designer/`, `copilot/`, `palette/`, `properties/`, `toolbar/`) | `apps/worker` `report-generate.job` (render → PKI sign → S3), broadcasting |
| **Report document-import (AI)** | `report_document_import` | `src/server/reports/import/` (rasterize, recognition→canvas), `src/server/reports/ai/` (vision recognizer, refine), `src/server/ai/providers/policy.ts` (vision chain) | `src/components/reports/designer/copilot/` (attach + review modal) | DOCX→PDF conversion in `apps/worker` (headless LibreOffice) |
| **AI capability** | `ai_capability`, `office_ai_settings`, `ai_eval` | `src/server/ai/capabilities/`, gated by Casbin scope `ai:*` | `src/hooks/useAI*`, `LocalSuggestionEngine` (Dexie) before LLM call | Nightly eval harness (toad-scheduler) |
| **Library (RAG)** | `library_chunk` | `src/server/ai/library/`, retrieval via pgvector | `src/app/(dashboard)/library/` | Document chunking + embedding, orphan sweep |
| **Alert / notification** | `alert`, `alert_recipient`, `alert_user`, `notification` | `src/server/repositories/alert.ts` | `src/app/(dashboard)/notifications/`, real-time via WS | Fan-out, WS push (with polling fallback) |
| **Consent** | `staff_consent_agreement`, `subject_consent_agreement`, `subject_consent_translation`, `subject_consent_acceptance` | `src/server/repositories/consent.ts` | `src/app/(dashboard)/consent/` | — |
| **Sync** | `sync_op_log`, `entity_version_log`, `sync_conflict` | `src/server/services/sync/` | `src/lib/sync/`, `dataRepository` dispatches online/offline | `apps/worker/src/` (reconciliation), `syncEngine` |
| **Data import** | `data_import_batch`, `data_import_row` | `src/server/services/import/` | `src/app/(dashboard)/.../import/` | Row-by-row validation + commit |
| **I18n** | `translation` | `src/server/i18n/`, `src/i18n/` | next-intl + `useTranslations()` (never hardcoded strings) | — |
| **Theme** | `app_theme`, `user_theme_preference` | `src/server/repositories/theme.ts` | `src/lib/theme/`, `src/context/ThemeContext` | — |
| **Audit / observability** | `system_log`, `unified_application_log`, `audit_access_log`, `retention_audit_log`, `anonymizer_log` | `src/server/logger/`, middleware | `src/app/(dashboard)/admin/logs/` (admin only) | Nightly AI-summarized insights |

## Cross-cutting boundary rules

These rules apply to *every* feature and are enforced by directory structure (see [`technical-domain.md`](./technical-domain.md) for rationale):

1. **`src/server/**` is server-only**. Never imported from a `'use client'` file. The boundary is crossed only through **Route Handlers** (`src/app/api/.../route.ts`) or **Server Actions**.
2. **`src/lib/**` is client-callable**. May import from `src/components/**`, `src/hooks/**`, and `@ga10/shared`. Never from `src/server/**`.
3. **`@ga10/shared`** holds cross-app types and Zod schemas. Both apps and both boundaries can import from it.
4. **`DataRepository`** is the single client-side entry point for entity CRUD. It dispatches online/offline internally. Use `dataRepository.getMany('beneficiary', filter)`, *not* `fetch('/api/beneficiary')`.
5. **AI capabilities** are *registered*, not free-form. New AI features add a row to `ai_capability`, define a casbin scope `ai:<feature>`, and check the scope at the entry point.
6. **All user-visible strings** go through `useTranslations()` (next-intl). No hardcoded UI text.

## Where to start when adding a feature

| If the feature is... | Start by reading |
|---|---|
| A new entity / table | `.claude/skills/add-prisma-migration/SKILL.md`, then `.claude/rules/prisma.md` and `.claude/rules/server-layer.md`. |
| A new REST endpoint | `.claude/skills/add-api-endpoint/SKILL.md`, `_templates/route-handler.template.ts`. |
| A new page | `.claude/skills/new-page/SKILL.md`. |
| A new background job | `.claude/skills/add-background-job/SKILL.md`, `.claude/rules/worker.md`. |
| A new WebSocket event | `.claude/skills/add-websocket-event/SKILL.md`, `packages/shared/src/types/ws-events.ts`. |
| A new AI capability | `.claude/skills/add-ai-capability/SKILL.md`, `.claude/rules/ai-service.md`. |
| A new field type in forms | `.claude/skills/new-field-type/SKILL.md`. |
| A new translation key | `.claude/skills/add-translation-key/SKILL.md`. |
| A new module / domain | `.claude/skills/new-module/SKILL.md`, then `new-module-agents-md`. |
