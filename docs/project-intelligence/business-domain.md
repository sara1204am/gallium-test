# Business Domain

> Bounded contexts, entities, and vocabulary of the Gallium platform.

## The product in five lines

Gallium is a **Next.js 15 full-stack PWA** for organizations that work with **beneficiaries** (people receiving services: students, patients, clients, refugees, etc.). It is **offline-first** (Dexie + OPFS, sync on reconnect), **AI-first** (suggestions, validation, autofill, chat, RAG over a document library), **multi-tenant** at the office level (hierarchical offices with role-based access via Casbin), and centered on three operational pillars: structured data intake via **forms**, document management via the **DMS**, and decision support via **reports** and **semantic search**.

## Bounded contexts

The Prisma schema, the module layout, and the per-directory `AGENTS.md` files organize naturally into these contexts:

### 1. Identity & Access
Staff users and how they authenticate. Sessions, passkeys (WebAuthn), password fallback (with self-service reset tokens), email verification, invitations, login auditing, and per-user UI preferences (saved table filters, ad-hoc configuration). ACL is policy-driven via Casbin.

**Entities:** `user`, `passkey_credential`, `passkey_challenge`, `passkey_recovery_request`, `password_reset_token`, `user_invitation`, `user_login_log`, `audit_access_log`, `role`, `role_mapping`, `casbin_rule`, `user_browser_preset`, `user_configuration`.

### 2. Organization
Offices arranged in a hierarchy with their own settings, AI budgets, theme overrides, and geographic data. Roles map staff to permission scopes. Multi-tenancy is *office-scoped*, not strictly isolated.

**Entities:** `office`, `user_office`, `office_ai_settings`, `app_theme`.

### 3. Beneficiaries
The central domain. A beneficiary is the *subject* of data collection. Entities support **versioning** (for offline sync reconciliation) and **embeddings** (for semantic search). A separate "person account" allows a beneficiary to log into a public portal with magic links or OTP.

**Entities:** `beneficiary`, `person_account`, `person_account_magic_link`, `person_account_otp`, `search_index`, `entity_version_log`. Per-beneficiary satellites: `beneficiary_contact` (emergency/related contacts), `beneficiary_note` (case notes), `beneficiary_form_assignment` (forms assigned to a beneficiary).

### 4. Forms & Intake
Two coexisting systems:
- **Legacy Form Builder** — `form_definition`, `form_definition_h`, `form_field_config`, `form_field_override`, `form_relation`, `form_response`, `form_marketplace`, `form_assignment`, `form_standalone`, `form_page`, `form_placement`, `form_access_token`, `form_schema_draft`.
- **Form Engine** (newer, supersedes Form Builder v3) — visual workbench: `form_engine_project`, `form_engine_component`, `form_engine_service`, `form_engine_workbench_form`, `form_engine_form_version`, `form_engine_catalog`, `form_engine_service_form` (service↔form join), `form_engine_form_undo_log` (per-author edit history). The shorter `fe_*` aliases — `fe_project`, `fe_component`, `fe_service`, `fe_service_form`, `fe_workbench_form`, `fe_form_version`, `fe_undo_log` — are the current table names for the same Form Engine entities.

Supporting form models: `form_definition_version` (versioned snapshots of a legacy definition), `form_field_value` (normalized per-field response values), `form_response_amendment` (audited edits to a submitted response), `form_template` + `form_template_category` (reusable form starters), `form_profile_config` (per-profile field visibility), `form_pivot_meta` + `form_pivot_data_source` (pivot/cross-tab reporting over responses), and `form_export_job` (async response export).

Both produce form responses. Standalone forms can be exposed publicly without login (anonymous submission via access tokens).

### 5. Document Management (DMS)
Upload, store (MinIO/S3), parse (OCR via Tesseract, transcription via Whisper), scan for malware (ClamAV), chunk and embed for retrieval. Documents have access logs and can be shared via signed links. DMS files are *per-record* (attached to a specific beneficiary, form response, or other entity).

**Entities:** `dms`, `dms_def`, `dms_log`, `dms_chunk`, `dms_version` (revision history of a stored file).

### 6. Library & Knowledge Base
Organization-wide curated documents (training material, reference docs, shared knowledge) distinct from per-record DMS files. Supports multipart upload sessions, versioned file revisions, per-user reading progress for Tier-3 sync, attachments to other entities (beneficiary, form, etc.), and chunked embeddings for RAG Q&A.

**Entities:** `library_chunk`, `library_attachment`, `library_file_version`, `library_log`, `library_progress`, `library_upload_session`, `library_favorite` (per-user bookmarked library items).

### 7. Catalogs
Lookup tables organized as a DAG (country → region → city, etc.), with i18n translations and inter-catalog dependencies. Used by forms, beneficiaries, address book, and reports.

**Entities:** `catalog`, `catalog_item`, `catalog_dependency`.

### 8. Address Book & Communications
Directory of non-staff contacts (partners, vendors, external collaborators) with a relationship graph, smart lists, communication logs (email, SMS, WhatsApp, calls, notes), and enrichment from external services.

**Entities:** `address_book`, `address_book_relationship`, `address_book_saved_search`, `comms_log`.

### 9. Reports
A full **visual report studio**, not just SQL templates. The **Report Designer** is a drag-and-drop canvas: a template is a `CanvasState` (pages → positioned elements) persisted as JSON in `report_template_v2.canvas_json`, with versioned snapshots in `report_template_version`. Elements include text, tables, charts, KPIs, images, QR/barcodes, signatures, page numbers, sub-reports, and **shapes** (rectangle / ellipse / triangle / line / band, each with fill, border, and rotation). A natural-language **AI copilot** edits the canvas, and one-click **header/footer presets** apply shared zones.

Templates can be **bootstrapped from an existing document**: the user uploads a PDF, image, or Word file and AI **vision** recognizes its structure (rasterize → vision, per brief §19 — never text extraction) into a unified **`RecognizedSpec`**, which a deterministic mapper turns into an editable canvas. Async DOCX conversions are tracked in `report_document_import`.

Data comes from whitelisted datasources (Prisma query, REST, GraphQL, static) with Zod-validated parameters; a **Dynamic Query Builder** lets non-SQL users compose queries (`custom_query_definition`). Rendering/export runs through a frontend engine (@react-pdf) or a backend engine (Puppeteer HTML→PDF, DOCX) in the worker, producing `generated_report` records, optionally **PKI-signed**. Templates can be **published to a marketplace**, and reports **scheduled and broadcast** (email / WhatsApp / Slack) via subscriptions.

**Entities:**
- *Designer / templates:* `ReportTemplate` (table `report_template_v2`), `ReportTemplateVersion`, `GeneratedReport`, `ReportApiKey`, `custom_query_definition`.
- *Document-import:* `ReportDocumentImport`.
- *Signing (PKI):* `PkiCertificate`, `UserCertificate`, `RevokedCertificate`, `SignatureAuditLog`, `ReportSignature` (per-generated-report signature record).
- *Config:* `ReportSettings` (module-level report configuration).
- *Subscriptions & broadcasting:* `ReportSubscription`, `SubscriptionExecution`, `Broadcasting`, `BroadcastRecipient`.
- *Legacy:* `report_template`, `report_execution`, `report_subreport`, `report_definition`, `report_definition_h`.

### 10. AI & Semantic Search
A registry of AI capabilities (`ai_capability`) with per-office overrides (`office_ai_settings`) scoped through Casbin. Semantic search uses pgvector embeddings on beneficiaries and library chunks. A nightly eval harness (`ai_eval`) regression-tests prompt quality. Every LLM call is logged to `ai_prompt_log` with a `surface` field (`web` / `mcp-runtime` / `portal`) for cost attribution and per-office budget enforcement.

**Entities:** `ai_capability`, `office_ai_settings`, `ai_eval`, `ai_prompt_log`, `user_ai_settings` (per-user AI preferences, e.g. PII opt-out and model defaults).

### 11. Consent & Compliance
Staff consent agreements, subject (beneficiary) consent agreements with i18n translations and acceptance tracking, GDPR-style anonymization with audit trail. `retention_policy` rows drive automated retention/deletion jobs per model, with their outcomes recorded in `retention_audit_log`.

**Entities:** `staff_consent_agreement`, `subject_consent_agreement`, `subject_consent_translation`, `subject_consent_acceptance`, `retention_audit_log`, `retention_policy`, `anonymizer_log`, `anonymizer_preset` (reusable redaction rule sets). The current consolidated consent tables are `consent_agreement`, `consent_translation`, and `consent_acceptance`.

### 12. Sync & Versioning
Offline-first machinery: Dexie (IndexedDB) for structured data, OPFS for file blobs, `sync_op_log` for client→server operations, `entity_version_log` for entity-level change tracking, `sync_conflict` for reconciliation.

### 13. Data Import / Export
Bulk import from CSV/XLSX with row-level status tracking (`data_import_batch`, `data_import_row`), with mapping, validation, and rollback.

### 14. I18n, Theming, Notifications
- **i18n**: database-driven translations (`translation`), not JSON files. next-intl on the request side. `translation_change` is the audit trail of key edits and global publish/restore events.
- **Theming**: per-office themes (`app_theme`), per-user theme preferences (`user_theme_preference`).
- **Notifications**: `alert` (broadcast with fan-out to `alert_user`) vs `notification` (per-user feed). `alert_template` holds reusable alert presets; `internal_message` is the staff-to-staff direct messaging table.

### 15. Observability
HTTP middleware writes to `system_log` (read-only from UI). Domain events (form submitted, ACL edited, beneficiary anonymized) land in `unified_application_log` with module + action + metadata. Per-row write trails with diff JSON live in `entity_audit_log`. User-submitted feedback with optional screenshot lands in `bug_report`. A nightly task summarizes the above via the AI capability layer and surfaces insights in `/admin/logs`.

**Entities:** `system_log`, `unified_application_log`, `entity_audit_log`, `bug_report`. Bug-report workflow tables: `bug_report_assignment` (triage owner), `bug_report_comment` (discussion thread), `bug_report_history` (status/field change log). `system_setting` is the global key/value store for platform-wide configuration.

### 16. Service Delivery & Outcomes (Casper)
The operational case-management layer migrated from the legacy Casper system. Centers deliver services and run activities; beneficiaries enroll, engage, and progress along pathways; outcomes are measured against indicators and scales; in-kind donations are tracked.

**Entities:**
- *Centers & services:* `center`, `center_service`, `center_required_doc`, `center_enrollment`, `office_center` (office↔center join), `service_activity`, `service_required_doc`.
- *Activities & engagement:* `activity`, `activity_event`, `activity_event_specialist` (specialist staffing of an event), `engagement`, `enrollment_note`, `pathway`.
- *Outcomes & measurement:* `indicator`, `indicator_field_binding` (links an indicator to a form field), `measurement`, `measurement_scale`, `scale_option`.
- *Donations:* `donation`, `donation_line`, `donation_item`.

### 17. Beneficiary Portal
The self-service portal where a beneficiary (via `person_account`) manages their own engagement: calendar, certificates, library, notifications, support tickets, and an AI assistant. These tables are portal-scoped (separate JWT audience) and distinct from the staff-facing equivalents.

**Entities:** `portal_invitation`, `portal_email_verification`, `portal_password_reset`, `portal_emergency_contact`, `portal_calendar_event`, `portal_certificate`, `portal_notification`, `portal_faq`, `portal_library_item`, `portal_library_favorite`, `portal_support_ticket`, `portal_support_ticket_message`, `portal_assistant_log`.

## Glossary

| Term | Meaning |
|---|---|
| **Beneficiary** | A subject of data collection — the person the organization serves. Renamed from "student" in earlier versions. Supports versioning for offline sync and embeddings for semantic search. |
| **Intake** | The process of collecting initial data about a beneficiary or case, typically through a form. Drives `form_response`, populates `beneficiary` and related records. |
| **Form Engine** | The modern form-authoring system (visual workbench, services, catalogs, XLSX import/export). Supersedes the legacy Form Builder v3. New work goes here. |
| **DMS** | Document Management System. Files in MinIO/S3, parsed text in `dms`, chunked + embedded text in `dms_chunk`. Drives RAG and library search. |
| **Catalog** | A lookup table (countries, genders, grade levels, etc.). Multi-level DAG with i18n. Forms reference catalogs; catalog items have dependencies. |
| **Anonymize** | The GDPR-driven process of irreversibly scrubbing a beneficiary's personal data. Logged in `anonymizer_log`. Triggered manually or by retention policy. |
| **Person account** | A beneficiary's own digital account. Distinct from a `user` (staff). Logs in via magic link or OTP, can view their own responses and documents. |
| **Address book** | A directory of *non-staff* contacts the organization interacts with. Enriched, dedup'd via embeddings, with a relationship graph. |
| **Standalone form** | A form exposed publicly without login. Reached via a shareable link, a portal landing page (`form_page`), or an embedded widget (`form_placement`). Access controlled by `form_access_token`. |
| **Offline-first / Sync** | Local Dexie cache + OPFS for files. Operations queued in `sync_op_log` while offline. On reconnect, the worker reconciles via `entity_version_log` and resolves conflicts in `sync_conflict`. |
| **AI capability** | A registered, scoped AI feature (e.g. `ai:form-suggest`, `ai:autofill`). Centrally managed in `ai_capability`, optionally overridden per office in `office_ai_settings`, and gated by Casbin. |
| **Report Designer** | The visual, JasperReports-like report studio. A template is a `CanvasState` (pages → elements) stored as JSON in `report_template_v2.canvas_json`. Edited via drag-and-drop, a properties panel, and an AI copilot. |
| **RecognizedSpec** | The unified, Zod-validated artifact produced when AI vision recognizes an uploaded document (normalized 0..1 bounding boxes). A deterministic mapper turns it into an editable `CanvasState`. The bridge between document-import and the designer. |
| **Tier / Phase** | The build tracks features by maturity. **Phase 1** is the MVP scope: auth + user + office + catalog + beneficiary. Later phases extend into forms, DMS, reporting, and AI. |

## Phase / scope boundaries

Per `apps/web/AGENTS.md`, the build is staged. **Phase 1** (current MVP) covers: auth, user, office, catalog, beneficiary. **Later phases** cover: forms (legacy + Form Engine), DMS, library, address book, reports, AI capabilities, observability dashboards.

The Prisma schema already contains tables for later phases — the schema runs ahead of the wired UI. When a model exists but no `apps/web/src/app/.../` route consumes it, treat it as planned-but-not-built and check before assuming behavior.

## Related documents

- Stack rationale → [`technical-domain.md`](./technical-domain.md)
- Domain-to-tech mapping → [`business-tech-bridge.md`](./business-tech-bridge.md)
- Directory map → [`navigation.md`](./navigation.md)
