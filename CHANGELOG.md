# Changelog

All notable changes to this project are documented here.
Format based on Keep a Changelog; versions follow SemVer.

> **Reading guide.** This `0.1.0` entry is a hand-authored **product overview**
> grouped by **product domain** (Reports, Forms engine, …). From `0.1.1` onward
> entries are **generated automatically from conventional commits** and grouped by
> **change type** (Features, Bug Fixes, Internal changes) with per-commit links —
> so the two taxonomies coexist by design. Note `0.1.0` is the managed baseline and
> is intentionally lower than the pre-automation prod version `0.1.6`: the release
> pipeline keys its first-run guard on "no `v*` tag" to cut `v0.1.0` once, then
> bumps patch (`0.1.1`, `0.1.2`, …) on every later deploy.

## [0.1.1] — 2026-06-29

> **Areas touched:** /admin/reports, /reports

### Features
- **reports:** visual before/after preview for AI edit proposals ([`7d95117c`](https://github.com/TutatorDev/gallium-10/commit/7d95117c))
- **reports:** canvas JSON import/export with schema validation ([`06e939cd`](https://github.com/TutatorDev/gallium-10/commit/06e939cd))
- **reports:** designer AI assistant drawer + canvas export/import refinement ([`c07df789`](https://github.com/TutatorDev/gallium-10/commit/c07df789))
- **reports:** signature cargo, designer add-component UX, wizard AI layout config ([`0bd2a4a7`](https://github.com/TutatorDev/gallium-10/commit/0bd2a4a7))
- **reports:** confirm save/publish when validations are pending ([`bb498d8c`](https://github.com/TutatorDev/gallium-10/commit/bb498d8c))
- **reports:** designer lint — outside-margin, empty-value, empty-pivot ([`247cbe23`](https://github.com/TutatorDev/gallium-10/commit/247cbe23))
- **reports:** new text/number/qr/barcode elements start empty ([`5e532723`](https://github.com/TutatorDev/gallium-10/commit/5e532723))

### Bug Fixes
- widen GeneratedReport.requestedBy to VarChar(100) (P2000 on subscription job) ([`f07e4daa`](https://github.com/TutatorDev/gallium-10/commit/f07e4daa))
- **reports:** address PR #39 validation nits (strict schemas, ROLES const, input caps) ([`76d1cb56`](https://github.com/TutatorDev/gallium-10/commit/76d1cb56)) [#39](https://github.com/TutatorDev/gallium-10/issues/39)
- **reports:** address PR #39 review (red tests + server/lib import + i18n) ([`47d805d2`](https://github.com/TutatorDev/gallium-10/commit/47d805d2)) [#39](https://github.com/TutatorDev/gallium-10/issues/39)
- **reports:** close QA P2 findings (audit, api-key seed, 400s, access scoping) ([`644418ee`](https://github.com/TutatorDev/gallium-10/commit/644418ee))
- **reports:** close QA P1 security findings (IDOR, SSRF, super_admin, edge auth) ([`0a73fa8b`](https://github.com/TutatorDev/gallium-10/commit/0a73fa8b))
- **reports:** designer onboarding tour, templates edit loader, i18n placeholder ([`c6b56db6`](https://github.com/TutatorDev/gallium-10/commit/c6b56db6))
- **reports:** scalar element formulas, display conditions, color picker + i18n ([`bc8be123`](https://github.com/TutatorDev/gallium-10/commit/bc8be123))

<details>
<summary>Internal changes</summary>

### Chores
- **i18n:** remove orphan legacy dashboardPages.reports namespace ([`eade0112`](https://github.com/TutatorDev/gallium-10/commit/eade0112))

</details>

_Contributors: sara1204am_

## [0.1.0] — 2026-06-26

Initial release of **Gallium** — a full-stack case-management and program-operations
platform. This first entry is a product overview of the capabilities the platform
ships with (not a commit log); from the next release onward, entries are generated
automatically from conventional commits.

### Case management & beneficiaries
- 360° beneficiary workspace: summary, forms, documents, alerts, reports, history and notes in one place, with colored activity notes, inline tags, soft-delete/restore and bulk actions.
- Address Book (CRM): contacts directory with table/card views, communications log, relationships, deduplication, quality scoring, vCard/QR, and email/SMS outreach.
- Activity logging: record hours and service events against beneficiaries.

### Forms engine (Ga10Forms)
- Visual form builder with drag-and-drop canvas, live preview, versioning and undo/redo.
- AI-assisted authoring: field generation, expression building, and schema translation.
- Catalog-backed choice fields, submissions list and export.
- Standalone forms: embed published forms (inline, modal, sidebar, widget or dedicated page) with single-use access tokens and optional alert fan-out.

### Reports
- Figma-style visual report designer on a canvas, with datasource builder and live preview.
- PDF/DOCX generation with PKI digital signatures (PAdES) and an interactive native signature field.
- Scheduled recurring generation (subscriptions), bulk fan-out delivery (broadcasting) and generation history.
- Template marketplace, Report-as-API keys, public QR verification, and admin tooling (queue monitor, PKI bootstrap, settings).

### Insights & analytics
- Read-only case-management dashboards (caseload, demographics, risk levels, enrollment, form completion, outcome trends, team activity) with date filtering, office scoping and Print/PDF export.
- Personalizable widget-based home dashboard with KPI cards, charts and activity feed.

### Indicators & outcomes
- Manage outcome indicators and ordered measurement scales; bind indicators to form fields to extract measurements automatically on approval.
- Validations queue: review, approve/reject form responses with role-based eligibility.

### Documents & knowledge
- Document management (DMS): upload, preview, edit, versioning, virus-scan status, download and soft-delete/restore.
- Library / knowledge base with favorites, AI-powered search, and public (no-auth) QuickLink shares.
- Document processing jobs: OCR, PDF/DOCX text extraction, audio transcription, and semantic-search embeddings.

### Beneficiary portal (self-service)
- Personal dashboard, assigned forms with draft-save, documents upload/download, library, calendar, certificates, and help/support tickets.
- Account self-management: profile, security (sessions, password, passkeys, recovery codes), notification preferences, and a first-run onboarding wizard.

### AI assistance
- Global AI assistant available across the app (read-only Q&A in the portal).
- AI helpers throughout: field/column suggestions, natural-language data filters, anomaly detection, translation, contact enrichment, and voice form-fill.
- Forge: feature-brief-to-draft-PR code-generation pipeline (admin/dev).

### Data administration
- Unified import wizard (CSV/XLSX): mapping with saved templates, AI quality report, dry-run preview with row diffs, execute with ETA and rollback.
- Hierarchical catalogs editor with per-language values, AI translation/suggestions and import/export.
- Data quality: contact merge, overlap detection, completeness scoring.

### Organization & program structure
- Hierarchical office management with tree and map (Leaflet) views, per-office stats and trash/restore.
- Program setup entities: centers, services, activities and beneficiary pathways.
- Supporting catalogs: document types and donation items.

### Users, roles & access
- Staff account management (invite, edit, activate/deactivate, roles and office assignment).
- Beneficiary portal account administration (magic-link/OTP logins, suspend/reactivate).
- Role-based access control (Casbin) with office-scoped, resource-level permissions.

### Notifications & communication
- In-app notification inbox with unread filtering and topbar bell sync.
- Admin alerts/broadcasts to users, roles, offices or everyone, with scheduling, read receipts and CSV export.
- Asynchronous email delivery (invitations, resets, assignments, reports, portal alerts) and Web Push.

### Authentication & security
- Credential login plus magic-link/OTP (portal), self-registration with email verification, staff invitations, and password reset.
- Passkeys / WebAuthn with recovery codes, active-session management and revocation.
- PKI: certificate authority bootstrap, certificate issuance/revocation, and PAdES PDF signing.

### Consent & compliance
- Versioned multilingual consent agreements (staff and subject audiences) with a full-screen acceptance gate, acceptance tracking and AI assists (draft, improve, GDPR audit, translate).
- Audit trail of all entity changes (before/after diffs) and of admin searches over personal data.
- GDPR data-export requests, account anonymization/deletion, and PII redaction (Anonymizer) with previews and audit.

### Internationalization
- 7 languages (English, Spanish, French, German, Italian, Portuguese, Arabic) with right-to-left support for Arabic and a full Translation Manager (draft → publish, coverage dashboards, AI generation/review, import/export, history/revert).

### Offline-first
- Client-side database (Dexie) with a shared-worker sync engine: push/pull, conflict detection and resolution UI, full re-sync on staleness, and an unsaved-changes guard.

### Monitoring & operations
- Health dashboard (database + queues, auto-refresh) and sync telemetry (per-entity counters, conflicts, connectivity transitions).
- Unified logs viewer (system, audit, app, entity, sessions) with AI insights, queue stats board, and configurable data-retention policies.
- Bug reporting: a global submit widget for end users plus an admin triage queue (kanban, SLA tracking, severity/assignment, analytics).
- AI usage monitoring and analytics dashboard.

### System configuration
- Superadmin system settings across appearance/branding, access, localization, performance, data and file-upload limits, with branding uploads and a change audit trail.
- Schema Studio (dev-only): natural-language Prisma schema edits with SQL preview and undo.

### Platform & integration
- REST API with OpenAPI/Swagger docs and Report-as-API keys (hashed) for integrations and webhooks.
- Global semantic search and a data browser with AI-assisted columns, filters and summaries.
- Background-job platform (BullMQ) powering reports, documents, notifications, imports, translations and outcome extraction.

[0.1.1]: https://github.com/TutatorDev/gallium-10/compare/v0.1.0...v0.1.1
[0.1.0]: https://github.com/TutatorDev/gallium-10/releases/tag/v0.1.0
