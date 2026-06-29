# Navigation

> Directory map of the monorepo with inline purpose, and per-task shortcuts into the operational AI layer.

## Repo top-level

```
gallium-10/
├── apps/                     — Runtime applications
│   ├── web/                  — Next.js 15 app (HTTP + SSR + Route Handlers + Prisma)
│   └── worker/               — Node 22 process (ws server, BullMQ jobs, scheduler)
├── packages/                 — Cross-app code
│   ├── shared/               — Types, Zod schemas, constants (used by both apps)
│   ├── mcp/                  — Model Context Protocol gateway
│   └── mcp-runtime/          — MCP runtime handler
├── _templates/               — Code skeletons with {{placeholders}} (used by skills)
├── infra/                    — Infrastructure config (compose helpers, init scripts)
├── nginx/                    — Reverse proxy config (local dev only; NPM owns prod)
├── scripts/                  — Repo-level scripts (orchestration generator, etc.)
├── eval/                     — AI eval harness
├── .github/
│   └── workflows/deploy.yml  — CI/CD pipeline (push to master → build → deploy)
├── .claude/                  — AI operational layer
│   ├── rules/                — Globbed rules, auto-applied by path
│   ├── skills/               — Repeatable workflows
│   └── CLAUDE.md             — Pointer to root AGENTS.md
├── docs/                     — Project intelligence (this folder)
├── AGENTS.md                 — Root AI operational doc
├── ecosystem.config.js       — PM2 app definitions (ga10-web id 0, ga10-worker id 2)
├── docker-compose.portainer.yml — Zinc-pattern Portainer stack (bind mount for .env)
├── orchestration-config.md   — Module → subagent / model-tier mapping
└── reqs.md                   — Long-form product spec (large; historical)
```

## `apps/web/src/`

```
apps/web/src/
├── app/                      — Next.js 15 App Router
│   ├── (dashboard)/          — Authenticated staff UI (beneficiaries, forms, dms,
│   │                           library, reports, admin, users, offices, settings...)
│   ├── (portal)/             — Public portal (anonymous standalone forms,
│   │                           person-account login, shared links)
│   ├── @modal/               — Parallel route slot for modal forms (intercepting)
│   ├── api/                  — REST Route Handlers
│   ├── auth/                 — Login, passkey, recovery
│   ├── f/                    — Public form shortlinks (`/f/[slug]`)
│   └── layout.tsx            — Root layout
├── server/                   — SERVER-ONLY (never imported from 'use client')
│   ├── ai/                   — AI capabilities, LLM clients, eval harness
│   ├── auth/                 — Sessions, passkey, casbin, person-account auth
│   ├── db/                   — Prisma helpers
│   ├── env/                  — Validated server-side env vars
│   ├── http/                 — Request context, middleware helpers
│   ├── logger/               — Structured logger (writes to unified_application_log)
│   ├── mailer/               — Email sending
│   ├── prisma-*/             — Prisma extensions (slow-query tracking, etc.)
│   ├── queues/               — BullMQ producers
│   ├── repositories/         — ONE FILE PER PRISMA MODEL
│   ├── reports/              — Report engine + AI document-import (import/, ai/),
│   │                           layout/, copilot/, pki/, queries/, scheduler/, delivery/
│   ├── scan/                 — ClamAV malware scanning adapters
│   ├── schema-studio/        — Form-schema runtime helpers
│   ├── services/             — Multi-repo orchestration (form-engine, sync, import...)
│   └── storage/              — MinIO/S3 (presigned URLs, lifecycle, multipart)
├── components/               — Cross-feature React components (PrimeReact)
│   ├── form-engine/          — Form Engine workbench UI
│   ├── forms/                — Legacy form UI + modal patterns
│   ├── modal/                — Modal-route helpers
│   ├── reports/              — Report Designer (designer/: canvas, copilot, palette,
│   │                           properties, toolbar, elements) + wizard, marketplace,
│   │                           subscription, broadcasting, viewer, verify, data-builder
│   └── ... (address-book, alerts, beneficiaries, catalog, dms, library,
│            offices, users, etc.)
├── hooks/                    — Custom React hooks (useAIAutoSuggest,
│                               useAIFormAssistant, useDataRepository,
│                               useWebSocket*, offline sync hooks)
├── lib/                      — Client-side libraries
│   ├── ai/                   — LocalSuggestionEngine, AI client wrappers
│   ├── catalog/              — Catalog client cache
│   ├── data/                 — DataRepository singleton (online/offline dispatch)
│   ├── db/                   — Dexie schema, OPFS helpers
│   ├── sync/                 — Sync orchestration, conflict resolution
│   └── ...
├── context/                  — React Context providers (Auth, Offline, WS, Theme)
├── i18n/                     — next-intl request config (DB-driven)
├── store/                    — Zustand stores (local feature state)
├── styles/                   — Global CSS, Tailwind base
├── stories/                  — Storybook
└── middleware.ts             — Next.js middleware (auth, locale, logging)
```

## `apps/worker/src/`

```
apps/worker/src/
├── index.ts                  — Bootstrap (Redis, Prisma, scheduler, jobs, ws)
├── adapters/                 — Storage adapters
├── ai/                       — Async AI task processing
├── channels/                 — Hub pub/sub
├── jobs/                     — BullMQ Worker definitions
│   ├── ocr.job.ts            — Tesseract OCR
│   ├── whisper.job.ts        — Audio transcription
│   ├── parse-document.job.ts — Text extraction + chunking + embedding
│   └── anonymize.job.ts      — GDPR anonymization
├── scheduler/                — toad-scheduler tasks
│   ├── library-orphan-sweep
│   ├── retention-cleanup
│   └── nightly-ai-eval
├── ws/                       — Raw ws server + auth
└── types/                    — Worker-local types
```

## `packages/`

```
packages/
├── shared/
│   ├── src/types/
│   │   ├── ws-events.ts      — Typed WebSocket event contracts
│   │   └── ...
│   ├── src/schemas/          — Zod schemas (fieldTypeSchema, formSchemaSchema, ...)
│   └── src/constants/
├── mcp/                      — MCP server for Claude integration
└── mcp-runtime/              — MCP runtime
```

## Where NOT to look

These directories exist but are noise for understanding the system:

- `node_modules/` — dependencies.
- `pnpm-lock.yaml` — lockfile.
- `apps/web/.next/`, `apps/worker/dist/` — build output.
- `apps/web/prisma/migrations/<old>/` — older migrations (55 total). The current schema is in `apps/web/prisma/schema.prisma`; only recent migrations matter for understanding current direction.
- `reqs.md` — 247 KB historical product spec. Skim the first ~200 lines for the "why"; do not load the whole file.

## Per-task shortcuts

When you know the kind of change you are making, jump directly to the skill or rule:

| Task | Go to |
|---|---|
| Add a REST endpoint | `.claude/skills/add-api-endpoint/SKILL.md` + `_templates/route-handler.template.ts` |
| Add a Prisma migration | `.claude/skills/add-prisma-migration/SKILL.md` + `.claude/rules/prisma.md` |
| Add a background job | `.claude/skills/add-background-job/SKILL.md` + `.claude/rules/worker.md` |
| Add a WebSocket event | `.claude/skills/add-websocket-event/SKILL.md` + `packages/shared/src/types/ws-events.ts` |
| Add a new page | `.claude/skills/new-page/SKILL.md` |
| Add a new module | `.claude/skills/new-module/SKILL.md` + `.claude/skills/new-module-agents-md/SKILL.md` |
| Add an AI capability | `.claude/skills/add-ai-capability/SKILL.md` + `.claude/rules/ai-service.md` |
| Add a new field type (Form Engine) | `.claude/skills/new-field-type/SKILL.md` + `.claude/rules/forms-engine.md` |
| Add a translation key | `.claude/skills/add-translation-key/SKILL.md` + `.claude/rules/i18n.md` |
| Convert a page-form to a modal | `.claude/skills/convert-form-to-modal/SKILL.md` |
| Create an `AGENTS.md` for a new dir | `.claude/skills/new-agents-md/SKILL.md` |
| Modify the deploy pipeline | `docs/project-intelligence/ci-cd.md` + `.github/workflows/deploy.yml` |
| Change a production secret | `docs/project-intelligence/ci-cd.md` § 4 (secrets table) + § 12 (how to add) |

## Where does X go?

A new change usually spans several layers. This table maps a *kind of change* to the directory it lives in (`{entity}` / `{domain}` / `{plural}` / `{feature}` are placeholders for the concrete name).

| Change | Where it goes |
|---|---|
| DB query (one file per Prisma model) | `apps/web/src/server/repositories/{entity}.repository.ts` |
| Business logic / ACL / cache (multi-repo orchestration) | `apps/web/src/server/services/{domain}.service.ts` |
| HTTP boundary + Zod validation | `apps/web/src/app/api/{plural}/route.ts` + schema in `apps/web/src/server/http/schemas/{entity}.ts` |
| Client fetch wrapper (called by components/hooks) | `apps/web/src/lib/api/{domain}.ts` |
| UI (cross-feature React) | `apps/web/src/components/{feature}/` |
| Page / route | `apps/web/src/app/(dashboard)/{feature}/` (or `(portal)/` for beneficiary-facing) |
| Background job (BullMQ) | producer in `apps/web/src/server/queues/{domain}.queue.ts`, consumer in `apps/worker/src/jobs/{domain}.job.ts` |
| Browser Web Worker (OPFS / sync / upload) | `apps/web/src/workers/` |
| Cross-app type / Zod schema | `packages/shared/src/types/` or `packages/shared/src/schemas/` |

Boundary reminder: `src/server/**` is server-only and is reached only through a Route Handler. `src/lib/**` is client-callable and must never import from `src/server/**`. See [`business-tech-bridge.md`](./business-tech-bridge.md) § "Cross-cutting boundary rules".

## Feature → files touched

Concrete examples of which files a typical change spans, end to end:

| Feature | Files |
|---|---|
| Beneficiaries list | `app/(dashboard)/beneficiaries/page.tsx` + `beneficiary-list-client.tsx` → `lib/api/beneficiary.ts` → `app/api/beneficiaries/route.ts` (+ `server/http/schemas/beneficiary.ts`) → `server/repositories/beneficiary.repository.ts` |
| Beneficiary detail — Notes tab | `app/(dashboard)/beneficiaries/[id]/notes/` (+ `tabs/`) → `lib/api/beneficiary-detail.ts` → `app/api/beneficiaries/[id]/...` → `server/repositories/beneficiary-note.repository.ts` |
| Add a beneficiary contact | `components/beneficiaries/` → `lib/api/beneficiary-contact.ts` → `server/http/schemas/beneficiary.ts` → `server/repositories/beneficiary-contact.repository.ts` |
| Anonymize a document (background job) | trigger via `server/queues/anonymizer.queue.ts` → consumed in `apps/worker/src/jobs/anonymizer.job.ts` (writes redacted output to MinIO) |
| Activity event (Casper service-delivery) | `app/(dashboard)/...` → `app/api/...` → `server/services/activity-event.service.ts` → repositories |
| WebSocket event | contract in `packages/shared/src/types/ws-events.ts` → emit in `apps/worker/src/ws/` → consume via `hooks/useWebSocket*` |

## Rule files (auto-applied by glob)

The `.claude/rules/*.md` set covers these areas. When editing files matched by a rule's `paths:` glob, the rule applies automatically:

- `ai-service.md`, `auth-acl.md`, `data-layer.md`, `forms-engine.md`, `i18n.md`, `prisma.md`, `react-patterns.md`, `security.md`, `server-layer.md`, `storage.md`, `testing.md`, `worker.md`, `prompts-confirmation.md`.

**Known gaps** (areas without a dedicated rule or skill yet):
- Observability / monitoring (`unified_application_log`, logger middleware).
- Playwright E2E patterns (unit/RTL covered by `testing.md`).
- Schema Studio (`src/server/schema-studio/`).
- Reports engine (`src/server/reports/`).
- Mailer service (`src/server/mailer/`).
- Multipart upload / large-file flows in DMS.
- Casbin policy editing from UI.

If a task touches one of these gaps, expect to read the code directly — there is no shortcut yet.

## Inventories (auto-generated)

The tables below are regenerated by `pnpm docs:generate`. Do not hand-edit content between the `<!-- DOCS:AUTO -->` markers — edits will be overwritten. To change what appears, change the underlying file (e.g. add an `AGENTS.md`, add a `.claude/rules/*.md`, edit a skill's `description:` frontmatter).

<!-- DOCS:AUTO:START agents-md-inventory -->
<!-- regenerated by `pnpm docs:generate` — do not edit between AUTO markers -->

### AGENTS.md inventory

Total: 232 files. Generated from the filesystem walk.

| Path | First line |
|---|---|
| `AGENTS.md` | A single Next.js 16 full-stack application plus a separate Node worker process. Offline-first PWA, AI-first UX, beneficiary-centric domain. |
| `apps/web/.stryker-tmp/sandbox-m7drWu/AGENTS.md` | Next.js 16 App Router app (Turbopack). Full-stack: SSR + Route Handlers + Prisma + AI. |
| `apps/web/.stryker-tmp/sandbox-m7drWu/src/AGENTS.md` | Source-tree root for the Next.js app. See parent `apps/web/AGENTS.md` for build |
| `apps/web/.stryker-tmp/sandbox-m7drWu/src/app/(dashboard)/_home/AGENTS.md` | A personalizable, widget-based dashboard that **replaces the home page** at `/`. Users create multiple |
| `apps/web/.stryker-tmp/sandbox-m7drWu/src/app/(dashboard)/address-book/AGENTS.md` | Staff-facing CRM-lite: contacts directory with table/card views, a rich 5-tab |
| `apps/web/.stryker-tmp/sandbox-m7drWu/src/app/(dashboard)/admin/AGENTS.md` | Back-office **admin section**. Every route here is admin-gated; the entry page is |
| `apps/web/.stryker-tmp/sandbox-m7drWu/src/app/(dashboard)/admin/alerts/AGENTS.md` | Broadcast messages / notifications / warnings to users, roles, offices, or everyone. Rebuilt from scratch 2026-06 against the approved proto |
| `apps/web/.stryker-tmp/sandbox-m7drWu/src/app/(dashboard)/admin/anonymizer/AGENTS.md` | Admin tool to permanently redact PII from entity records with `[REDACTED]`. |
| `apps/web/.stryker-tmp/sandbox-m7drWu/src/app/(dashboard)/admin/audit/AGENTS.md` | Read-only viewer for the **audit access log** — the trail of admin searches over |
| `apps/web/.stryker-tmp/sandbox-m7drWu/src/app/(dashboard)/admin/bug-reports/AGENTS.md` | Admin triage queue for user-submitted bug reports: list/kanban, detail drawer with |
| `apps/web/.stryker-tmp/sandbox-m7drWu/src/app/(dashboard)/admin/catalogs/AGENTS.md` | Single-screen workbench that replaced the former list + tabbed-detail editor. |
| `apps/web/.stryker-tmp/sandbox-m7drWu/src/app/(dashboard)/admin/consent/AGENTS.md` | Manage **consent agreements** (GDPR / data-processing terms) for two audiences — |
| `apps/web/.stryker-tmp/sandbox-m7drWu/src/app/(dashboard)/admin/forge/AGENTS.md` | UI front-end for **Forge** — the AI code-generation pipeline that turns a plain-language |
| `apps/web/.stryker-tmp/sandbox-m7drWu/src/app/(dashboard)/admin/form-engine/AGENTS.md` | **Casbin resource:** `form-engine` (actions: `read` / `author` / `publish`). |
| `apps/web/.stryker-tmp/sandbox-m7drWu/src/app/(dashboard)/admin/health/AGENTS.md` | Operational dashboards for system health. Two read-only, auto-refreshing panels: |
| `apps/web/.stryker-tmp/sandbox-m7drWu/src/app/(dashboard)/admin/import/AGENTS.md` | Unified Import v2 wizard. Single entry point for all bulk CSV/XLSX imports |
| `apps/web/.stryker-tmp/sandbox-m7drWu/src/app/(dashboard)/admin/indicators/AGENTS.md` | Admin CRUD for outcome **indicators** and their **field bindings** (sub-project D). |
| `apps/web/.stryker-tmp/sandbox-m7drWu/src/app/(dashboard)/admin/logs/AGENTS.md` | Unified admin log viewer with five tabbed browsers — **system**, **audit**, **app**, |
| `apps/web/.stryker-tmp/sandbox-m7drWu/src/app/(dashboard)/admin/marketplace/AGENTS.md` | Internal **form marketplace**: publish a `form_definition` as a reusable listing (with |
| `apps/web/.stryker-tmp/sandbox-m7drWu/src/app/(dashboard)/admin/measurement-scales/AGENTS.md` | Admin CRUD for outcome **measurement scales** and their **options** (sub-project D). |
| `apps/web/.stryker-tmp/sandbox-m7drWu/src/app/(dashboard)/admin/offices/AGENTS.md` | Hierarchical office management. Tree is the primary data view; Map is complementary. Refactored 2026-06 — see `docs/superpowers/specs/2026-0 |
| `apps/web/.stryker-tmp/sandbox-m7drWu/src/app/(dashboard)/admin/person-account/AGENTS.md` | Admin surface for **portal accounts** — the beneficiary self-service portal logins (magic-link + OTP, no password). Lets an admin list, sear |
| `apps/web/.stryker-tmp/sandbox-m7drWu/src/app/(dashboard)/admin/queues/AGENTS.md` | Read-only BullMQ stats board. Embeds in the admin sidebar; no Bull-Board / Arena. |
| `apps/web/.stryker-tmp/sandbox-m7drWu/src/app/(dashboard)/admin/retention/AGENTS.md` | Admin UI for **data-retention policies** — define "purge rows from log table X older than N days". Lists policies, lets an admin create one, |
| `apps/web/.stryker-tmp/sandbox-m7drWu/src/app/(dashboard)/admin/schema-studio/AGENTS.md` | **Dev-only** AI-assisted Prisma schema editor. An admin writes a natural-language prompt; an LLM proposes a structured schema diff (a list o |
| `apps/web/.stryker-tmp/sandbox-m7drWu/src/app/(dashboard)/admin/settings/AGENTS.md` | A small grab-bag of admin settings sub-pages. Currently **only the AI sub-page is real**; the theme sub-page is a redirect stub. |
| `apps/web/.stryker-tmp/sandbox-m7drWu/src/app/(dashboard)/admin/standalone-forms/AGENTS.md` | Admin surface for **standalone form intake** — exposing a published Ga10 form definition as a self-contained form that can be embedded aroun |
| `apps/web/.stryker-tmp/sandbox-m7drWu/src/app/(dashboard)/admin/system-settings/AGENTS.md` | Superadmin-only platform-wide configuration, backed by the `system_setting` key/value table. The nav is **6 functional DOMAINS** (§7 of the  |
| `apps/web/.stryker-tmp/sandbox-m7drWu/src/app/(dashboard)/admin/translations/AGENTS.md` | **Tier:** 3 (admin, AI-heavy, business-critical for every release). |
| `apps/web/.stryker-tmp/sandbox-m7drWu/src/app/(dashboard)/admin/users/AGENTS.md` | Manage **back-office (admin) users** — the staff accounts, distinct from beneficiary `person_account` portal logins. List/search/filter + in |
| `apps/web/.stryker-tmp/sandbox-m7drWu/src/app/(dashboard)/ai/AGENTS.md` | Thin stub. There is no standalone AI page — the Global AI Assistant is a floating |
| `apps/web/.stryker-tmp/sandbox-m7drWu/src/app/(dashboard)/beneficiaries/AGENTS.md` | Staff-facing CRUD + 360° detail workspace for the people the program serves. |
| `apps/web/.stryker-tmp/sandbox-m7drWu/src/app/(dashboard)/consent/AGENTS.md` | Full-screen gate that forces staff to accept the active staff agreement before |
| `apps/web/.stryker-tmp/sandbox-m7drWu/src/app/(dashboard)/dms/AGENTS.md` | Staff-facing document store: list/upload/preview/edit documents with virus-scan |
| `apps/web/.stryker-tmp/sandbox-m7drWu/src/app/(dashboard)/insights/AGENTS.md` | Read-only analytics dashboards for the Casper case-management domain (sub-project E). |
| `apps/web/.stryker-tmp/sandbox-m7drWu/src/app/(dashboard)/library/AGENTS.md` | Staff-facing knowledge/resource library plus a public QuickLink share route. |
| `apps/web/.stryker-tmp/sandbox-m7drWu/src/app/(dashboard)/log-hours/AGENTS.md` | Standalone page for staff/volunteers to log an activity event (hours of work against a |
| `apps/web/.stryker-tmp/sandbox-m7drWu/src/app/(dashboard)/notifications/AGENTS.md` | Single-page notifications inbox, `.g-*` styled (consistent with the alerts |
| `apps/web/.stryker-tmp/sandbox-m7drWu/src/app/(dashboard)/reports/AGENTS.md` | Staff-facing reports surface: author report templates on a visual canvas, |
| `apps/web/.stryker-tmp/sandbox-m7drWu/src/app/(dashboard)/reports/designer/[id]/AGENTS.md` | Figma/Tableau-style visual editor for a `report_template_v2`. This is the |
| `apps/web/.stryker-tmp/sandbox-m7drWu/src/app/(dashboard)/settings/AGENTS.md` | The signed-in user manages their own account: profile (name, contact, photo, |
| `apps/web/.stryker-tmp/sandbox-m7drWu/src/app/(dashboard)/sync/AGENTS.md` | Narrow slice of the offline-sync engine: a UI to review and resolve unresolved |
| `apps/web/.stryker-tmp/sandbox-m7drWu/src/app/(dashboard)/validations/AGENTS.md` | Global queue of form responses awaiting approval (sub-project C, forms workflow). |
| `apps/web/.stryker-tmp/sandbox-m7drWu/src/app/(dashboard)/welcome/AGENTS.md` | Centered, full-viewport onboarding wizard shown after first login: capture |
| `apps/web/.stryker-tmp/sandbox-m7drWu/src/app/(portal)/AGENTS.md` | Beneficiary Portal v2 route group. All portal pages (auth screens and app modules) live here under the `/portal` path prefix. |
| `apps/web/.stryker-tmp/sandbox-m7drWu/src/app/AGENTS.md` | Next.js 16 App Router: pages, layouts, Route Handlers, Server Actions. |
| `apps/web/.stryker-tmp/sandbox-m7drWu/src/app/api/AGENTS.md` | REST API surface for the platform. Every endpoint is a Next.js App Router **Route Handler** (`route.ts`) exporting one function per HTTP met |
| `apps/web/.stryker-tmp/sandbox-m7drWu/src/app/api/ai/AGENTS.md` | Generic AI capabilities (field suggestions, translation, anomaly detection, the agent, DataBrowser AI, office/catalog AI). Every route is wr |
| `apps/web/.stryker-tmp/sandbox-m7drWu/src/app/api/auth/AGENTS.md` | Staff and portal authentication: credential login, signup, token refresh, password reset, passkeys (WebAuthn), and portal magic-link / OTP. |
| `apps/web/.stryker-tmp/sandbox-m7drWu/src/app/api/dms/AGENTS.md` | Document Management System: upload (presign + confirm), download, versioning, parsing, soft-delete/restore, and bulk operations. Every route |
| `apps/web/.stryker-tmp/sandbox-m7drWu/src/app/api/form-engine/AGENTS.md` | Ga10Forms authoring engine API: workbench forms, reusable components, catalogs, drafts, submission/resolution, AI authoring, files, and expo |
| `apps/web/.stryker-tmp/sandbox-m7drWu/src/app/api/portal/AGENTS.md` | All Beneficiary Portal v2 REST endpoints. Every Route Handler here uses `withPortalAuth` (authenticated) or has its own public guard. |
| `apps/web/.stryker-tmp/sandbox-m7drWu/src/app/api/reports/AGENTS.md` | Reports module HTTP surface: template authoring, datasource resolution, async |
| `apps/web/.stryker-tmp/sandbox-m7drWu/src/app/api/sync/AGENTS.md` | Offline **Sync v2** transport: clients push local mutations and pull server changes, with conflict detection and resolution. Every route is  |
| `apps/web/.stryker-tmp/sandbox-m7drWu/src/app/api/translations/AGENTS.md` | Translation Manager admin API: translation keys, languages, version history, import/export, settings, and AI-assisted translation/tone. Ever |
| `apps/web/.stryker-tmp/sandbox-m7drWu/src/components/address-book/AGENTS.md` | The create/edit contact form and the modal shell that hosts it for the `address-book` route. |
| `apps/web/.stryker-tmp/sandbox-m7drWu/src/components/AGENTS.md` | Cross-feature React components. A component used by only one route is co-located in |
| `apps/web/.stryker-tmp/sandbox-m7drWu/src/components/ai/AGENTS.md` | Home for cross-feature, AI-facing React components. This is a namespace directory: the |
| `apps/web/.stryker-tmp/sandbox-m7drWu/src/components/ai/assistant/AGENTS.md` | A floating, role-aware conversational assistant mounted app-wide in the authenticated |
| `apps/web/.stryker-tmp/sandbox-m7drWu/src/components/ai/styling/AGENTS.md` | Renders the **`style` action card** for the Global AI Assistant. The card is |
| `apps/web/.stryker-tmp/sandbox-m7drWu/src/components/alerts/AGENTS.md` | Reusable form, detail and recipient-picker components for the alerts admin module, |
| `apps/web/.stryker-tmp/sandbox-m7drWu/src/components/AppShell/AGENTS.md` | The keystone layout for every authenticated page. `index.tsx` exports |
| `apps/web/.stryker-tmp/sandbox-m7drWu/src/components/auth/AGENTS.md` | Shared component library for the four unauthenticated auth screens |
| `apps/web/.stryker-tmp/sandbox-m7drWu/src/components/beneficiaries/AGENTS.md` | Reusable form-engine wrapper, catalog hook and presentational helpers for the |
| `apps/web/.stryker-tmp/sandbox-m7drWu/src/components/bug-reporter/AGENTS.md` | A floating "report a bug" widget mounted app-wide in the authenticated shell. It captures |
| `apps/web/.stryker-tmp/sandbox-m7drWu/src/components/catalog/AGENTS.md` | UI pieces for the `admin/catalogs` workbench: bulk export, CSV import wizard, and a multi-locale translation editor. |
| `apps/web/.stryker-tmp/sandbox-m7drWu/src/components/CommandPalette/AGENTS.md` | This directory holds **only** the client-safe navigation dataset for the palette. The |
| `apps/web/.stryker-tmp/sandbox-m7drWu/src/components/ConfirmActionDialog/AGENTS.md` | Shared, **domain-agnostic** modal to confirm any critical/destructive action |
| `apps/web/.stryker-tmp/sandbox-m7drWu/src/components/consent/AGENTS.md` | Self-contained components for the consent module, ported from the prototype's `screens-*` |
| `apps/web/.stryker-tmp/sandbox-m7drWu/src/components/databrowser-ui/AGENTS.md` | Shared bespoke `.g-*` primitives for the **DataBrowser + Library redesign** |
| `apps/web/.stryker-tmp/sandbox-m7drWu/src/components/DataBrowser/AGENTS.md` | Reused by every list screen: beneficiaries, admin/users, DMS, admin/logs, admin/audit, bug-reports. |
| `apps/web/.stryker-tmp/sandbox-m7drWu/src/components/dms/AGENTS.md` | PrimeReact-based UI pieces for the document management store (`/dms` route + the beneficiary Documents tab). All API access goes through `@/ |
| `apps/web/.stryker-tmp/sandbox-m7drWu/src/components/ForbiddenView/AGENTS.md` | Single component `index.tsx` exporting `ForbiddenView({ title?, message?, actionLabel?, |
| `apps/web/.stryker-tmp/sandbox-m7drWu/src/components/form-engine/AGENTS.md` | > Form Engine is Gallium's form-authoring studio. This directory holds the React |
| `apps/web/.stryker-tmp/sandbox-m7drWu/src/components/forms/AGENTS.md` | Renders a `FormField[]` schema (defined in `@ga10/shared/types/forms`) as a working |
| `apps/web/.stryker-tmp/sandbox-m7drWu/src/components/Ga10Upload/AGENTS.md` | Single component `Ga10Upload.tsx` exporting `Ga10Upload({ meta?, onDone? })` plus the |
| `apps/web/.stryker-tmp/sandbox-m7drWu/src/components/LanguageSelector/AGENTS.md` | Single component `index.tsx` exporting `LanguageSelector()`. Compact globe-icon dropdown |
| `apps/web/.stryker-tmp/sandbox-m7drWu/src/components/library/AGENTS.md` | All client UI for the staff-facing knowledge/resource library. The route shells |
| `apps/web/.stryker-tmp/sandbox-m7drWu/src/components/modal/AGENTS.md` | > Modal Forms turns every add/edit form into a dialog rendered over its list, |
| `apps/web/.stryker-tmp/sandbox-m7drWu/src/components/NotificationBell/AGENTS.md` | The topbar bell: unread badge + dropdown panel of recent notifications. |
| `apps/web/.stryker-tmp/sandbox-m7drWu/src/components/notifications/AGENTS.md` | The shared read-only modal that shows a single notification's full detail. |
| `apps/web/.stryker-tmp/sandbox-m7drWu/src/components/offices/AGENTS.md` | Reusable form + presentational components for the offices admin module. Consumed by |
| `apps/web/.stryker-tmp/sandbox-m7drWu/src/components/portal/AGENTS.md` | Portal-specific component library. All components here are scoped to the Beneficiary Portal v2 and use portal CSS custom properties exclusiv |
| `apps/web/.stryker-tmp/sandbox-m7drWu/src/components/RecentItems/AGENTS.md` | Single component `RecentItems.tsx` exporting `RecentItems({ emptyMessage?, clearLabel?, |
| `apps/web/.stryker-tmp/sandbox-m7drWu/src/components/reports/AGENTS.md` | > Client UI for the **reports module**: the visual **Report Designer** (canvas studio), the report **wizard**, datasource **data-builder**,  |
| `apps/web/.stryker-tmp/sandbox-m7drWu/src/components/tracking/AGENTS.md` | Thin Client Components that mount a tracking hook inside the authenticated shell. Each returns `null` — the hook owns all side effects. No U |
| `apps/web/.stryker-tmp/sandbox-m7drWu/src/components/ui/AGENTS.md` | Cross-feature low-level UI primitives. |
| `apps/web/.stryker-tmp/sandbox-m7drWu/src/components/UserAvatar/AGENTS.md` | Single component `index.tsx` exporting `UserAvatar({ user, size? })`. Renders the user's |
| `apps/web/.stryker-tmp/sandbox-m7drWu/src/components/users/AGENTS.md` | Chrome-agnostic form bodies for the `admin/users` module. Each renders only fields + a submit row (no page header, no dialog chrome), so the |
| `apps/web/.stryker-tmp/sandbox-m7drWu/src/context/AGENTS.md` | React context providers — app-wide client state that does not belong in a server store. |
| `apps/web/.stryker-tmp/sandbox-m7drWu/src/hooks/AGENTS.md` | Cross-cutting React hooks reused across features. A hook used by only one feature does |
| `apps/web/.stryker-tmp/sandbox-m7drWu/src/i18n/AGENTS.md` | next-intl request-side configuration. |
| `apps/web/.stryker-tmp/sandbox-m7drWu/src/lib/AGENTS.md` | Client-side libraries — browser-safe code shared across components and hooks. |
| `apps/web/.stryker-tmp/sandbox-m7drWu/src/lib/data/AGENTS.md` | The `dataRepository` (ADR-007) — the SINGLE client-side access point for the 13 |
| `apps/web/.stryker-tmp/sandbox-m7drWu/src/server/AGENTS.md` | **SERVER-ONLY** — never imported from a `'use client'` file. Next.js + Node.js only. |
| `apps/web/.stryker-tmp/sandbox-m7drWu/src/server/ai/AGENTS.md` | **SERVER-ONLY** — never imported from a `'use client'` file. The AI key |
| `apps/web/.stryker-tmp/sandbox-m7drWu/src/server/auth/AGENTS.md` | **SERVER-ONLY** — never imported from a `'use client'` file. Node.js crypto + `jose`. |
| `apps/web/.stryker-tmp/sandbox-m7drWu/src/server/crypto/AGENTS.md` | **SERVER-ONLY** — never imported from a `'use client'` file. Node.js crypto only. |
| `apps/web/.stryker-tmp/sandbox-m7drWu/src/server/db/AGENTS.md` | **SERVER-ONLY** — never imported from a `'use client'` file. |
| `apps/web/.stryker-tmp/sandbox-m7drWu/src/server/http/AGENTS.md` | **SERVER-ONLY** — never imported from a `'use client'` file. Next.js App Router only. |
| `apps/web/.stryker-tmp/sandbox-m7drWu/src/server/mailer/AGENTS.md` | **SERVER-ONLY** — never imported from a `'use client'` file. nodemailer + SMTP. |
| `apps/web/.stryker-tmp/sandbox-m7drWu/src/server/queues/AGENTS.md` | **SERVER-ONLY** — never imported from a `'use client'` file. BullMQ producers only. |
| `apps/web/.stryker-tmp/sandbox-m7drWu/src/server/reports/AGENTS.md` | Server-side reports module. Handles PDF/DOCX generation, PKI signing, scheduled broadcasting, whitelisted Prisma queries for datasources, pu |
| `apps/web/.stryker-tmp/sandbox-m7drWu/src/server/repositories/AGENTS.md` | **SERVER-ONLY** — never imported from a `'use client'` file. |
| `apps/web/.stryker-tmp/sandbox-m7drWu/src/server/repositories/form-engine/AGENTS.md` | > Data-access layer for the rebuilt Form Engine. One repository per `fe_*` |
| `apps/web/.stryker-tmp/sandbox-m7drWu/src/server/scan/AGENTS.md` | Pluggable virus-scanning and magic-byte validation for the Library Direct File |
| `apps/web/.stryker-tmp/sandbox-m7drWu/src/server/schema-studio/AGENTS.md` | **SERVER-ONLY** — never imported from a `'use client'` file. |
| `apps/web/.stryker-tmp/sandbox-m7drWu/src/server/services/AGENTS.md` | **SERVER-ONLY** — never imported from a `'use client'` file. |
| `apps/web/.stryker-tmp/sandbox-m7drWu/src/server/services/form-engine/AGENTS.md` | > Server-side domain services for the rebuilt Form Engine (Phase 2b). |
| `apps/web/.stryker-tmp/sandbox-m7drWu/src/server/storage/AGENTS.md` | `Storage` adapter for the DMS. MinIO across all tiers (dev + prod). |
| `apps/web/.stryker-tmp/sandbox-m7drWu/src/server/system-settings/AGENTS.md` | **SERVER-ONLY** — never imported from a `'use client'` file. |
| `apps/web/.stryker-tmp/sandbox-m7drWu/src/server/utils/AGENTS.md` | **SERVER-ONLY** — never imported from a `'use client'` file. |
| `apps/web/.stryker-tmp/sandbox-m7drWu/src/workers/AGENTS.md` | Web Worker entry points. These modules run in a Worker/SharedWorker scope, **not** |
| `apps/web/AGENTS.md` | Next.js 16 App Router app (Turbopack). Full-stack: SSR + Route Handlers + Prisma + AI. |
| `apps/web/src/AGENTS.md` | Source-tree root for the Next.js app. See parent `apps/web/AGENTS.md` for build |
| `apps/web/src/app/_auth/AGENTS.md` | Shared building blocks for the **staff** authentication surface — the |
| `apps/web/src/app/(dashboard)/_home/AGENTS.md` | A personalizable, widget-based dashboard that **replaces the home page** at `/`. Users create multiple |
| `apps/web/src/app/(dashboard)/address-book/AGENTS.md` | Staff-facing CRM-lite: contacts directory with table/card views, a rich 5-tab |
| `apps/web/src/app/(dashboard)/admin/AGENTS.md` | Back-office **admin section**. Every route here is admin-gated; the entry page is |
| `apps/web/src/app/(dashboard)/admin/alerts/AGENTS.md` | Broadcast messages / notifications / warnings to users, roles, offices, or everyone. Rebuilt from scratch 2026-06 against the approved proto |
| `apps/web/src/app/(dashboard)/admin/anonymizer/AGENTS.md` | Admin tool to permanently redact PII from entity records with `[REDACTED]`. |
| `apps/web/src/app/(dashboard)/admin/audit/AGENTS.md` | Read-only viewer for the **audit access log** — the trail of admin searches over |
| `apps/web/src/app/(dashboard)/admin/bug-reports/AGENTS.md` | Admin triage queue for user-submitted bug reports: list/kanban, detail drawer with |
| `apps/web/src/app/(dashboard)/admin/catalogs/AGENTS.md` | Single-screen workbench that replaced the former list + tabbed-detail editor. |
| `apps/web/src/app/(dashboard)/admin/consent/AGENTS.md` | Manage **consent agreements** (GDPR / data-processing terms) for two audiences — |
| `apps/web/src/app/(dashboard)/admin/forge/AGENTS.md` | UI front-end for **Forge** — the AI code-generation pipeline that turns a plain-language |
| `apps/web/src/app/(dashboard)/admin/form-engine/AGENTS.md` | **Casbin resource:** `form-engine` (actions: `read` / `author` / `publish`). |
| `apps/web/src/app/(dashboard)/admin/health/AGENTS.md` | Operational dashboards for system health. Two read-only, auto-refreshing panels: |
| `apps/web/src/app/(dashboard)/admin/import/AGENTS.md` | Unified Import v2 wizard. Single entry point for all bulk CSV/XLSX imports |
| `apps/web/src/app/(dashboard)/admin/indicators/AGENTS.md` | Admin CRUD for outcome **indicators** and their **field bindings** (sub-project D). |
| `apps/web/src/app/(dashboard)/admin/logs/AGENTS.md` | Unified admin log viewer with five tabbed browsers — **system**, **audit**, **app**, |
| `apps/web/src/app/(dashboard)/admin/marketplace/AGENTS.md` | Internal **form marketplace**: publish a `form_definition` as a reusable listing (with |
| `apps/web/src/app/(dashboard)/admin/measurement-scales/AGENTS.md` | Admin CRUD for outcome **measurement scales** and their **options** (sub-project D). |
| `apps/web/src/app/(dashboard)/admin/offices/AGENTS.md` | Hierarchical office management. Tree is the primary data view; Map is complementary. Refactored 2026-06 — see `docs/superpowers/specs/2026-0 |
| `apps/web/src/app/(dashboard)/admin/person-account/AGENTS.md` | Admin surface for **portal accounts** — the beneficiary self-service portal logins (magic-link + OTP, no password). Lets an admin list, sear |
| `apps/web/src/app/(dashboard)/admin/queues/AGENTS.md` | Read-only BullMQ stats board. Embeds in the admin sidebar; no Bull-Board / Arena. |
| `apps/web/src/app/(dashboard)/admin/retention/AGENTS.md` | Admin UI for **data-retention policies** — define "purge rows from log table X older than N days". Lists policies, lets an admin create one, |
| `apps/web/src/app/(dashboard)/admin/schema-studio/AGENTS.md` | **Dev-only** AI-assisted Prisma schema editor. An admin writes a natural-language prompt; an LLM proposes a structured schema diff (a list o |
| `apps/web/src/app/(dashboard)/admin/settings/AGENTS.md` | A small grab-bag of admin settings sub-pages. Currently **only the AI sub-page is real**; the theme sub-page is a redirect stub. |
| `apps/web/src/app/(dashboard)/admin/standalone-forms/AGENTS.md` | Admin surface for **standalone form intake** — exposing a published Ga10 form definition as a self-contained form that can be embedded aroun |
| `apps/web/src/app/(dashboard)/admin/system-settings/AGENTS.md` | Superadmin-only platform-wide configuration, backed by the `system_setting` key/value table. The nav is **6 functional DOMAINS** (§7 of the  |
| `apps/web/src/app/(dashboard)/admin/translations/AGENTS.md` | **Tier:** 3 (admin, AI-heavy, business-critical for every release). |
| `apps/web/src/app/(dashboard)/admin/users/AGENTS.md` | Manage **back-office (admin) users** — the staff accounts, distinct from beneficiary `person_account` portal logins. List/search/filter + in |
| `apps/web/src/app/(dashboard)/AGENTS.md` | Staff dashboard route group. Every authenticated staff-facing screen lives here: |
| `apps/web/src/app/(dashboard)/ai/AGENTS.md` | Thin stub. There is no standalone AI page — the Global AI Assistant is a floating |
| `apps/web/src/app/(dashboard)/beneficiaries/AGENTS.md` | Staff-facing CRUD + 360° detail workspace for the people the program serves. |
| `apps/web/src/app/(dashboard)/consent/AGENTS.md` | Full-screen gate that forces staff to accept the active staff agreement before |
| `apps/web/src/app/(dashboard)/dms/AGENTS.md` | Staff-facing document store: list/upload/preview/edit documents with virus-scan |
| `apps/web/src/app/(dashboard)/insights/AGENTS.md` | Read-only analytics dashboards for the Casper case-management domain (sub-project E). |
| `apps/web/src/app/(dashboard)/library/AGENTS.md` | Staff-facing knowledge/resource library plus a public QuickLink share route. |
| `apps/web/src/app/(dashboard)/log-hours/AGENTS.md` | Standalone page for staff/volunteers to log an activity event (hours of work against a |
| `apps/web/src/app/(dashboard)/notifications/AGENTS.md` | Single-page notifications inbox, `.g-*` styled (consistent with the alerts |
| `apps/web/src/app/(dashboard)/reports/AGENTS.md` | Staff-facing reports surface: author report templates on a visual canvas, |
| `apps/web/src/app/(dashboard)/reports/designer/[id]/AGENTS.md` | Figma/Tableau-style visual editor for a `report_template_v2`. This is the |
| `apps/web/src/app/(dashboard)/settings/AGENTS.md` | The signed-in user manages their own account: profile (name, contact, photo, |
| `apps/web/src/app/(dashboard)/sync/AGENTS.md` | Narrow slice of the offline-sync engine: a UI to review and resolve unresolved |
| `apps/web/src/app/(dashboard)/validations/AGENTS.md` | Global queue of form responses awaiting approval (sub-project C, forms workflow). |
| `apps/web/src/app/(dashboard)/welcome/AGENTS.md` | Centered, full-viewport onboarding wizard shown after first login: capture |
| `apps/web/src/app/(portal)/AGENTS.md` | Beneficiary Portal v2 route group. All portal pages (auth screens and app modules) live here under the `/portal` path prefix. |
| `apps/web/src/app/AGENTS.md` | Next.js 16 App Router: pages, layouts, Route Handlers, Server Actions. |
| `apps/web/src/app/api/AGENTS.md` | REST API surface for the platform. Every endpoint is a Next.js App Router **Route Handler** (`route.ts`) exporting one function per HTTP met |
| `apps/web/src/app/api/ai/AGENTS.md` | Generic AI capabilities (field suggestions, translation, anomaly detection, the agent, DataBrowser AI, office/catalog AI). Every route is wr |
| `apps/web/src/app/api/auth/AGENTS.md` | Staff and portal authentication: credential login, signup, token refresh, password reset, passkeys (WebAuthn), and portal magic-link / OTP. |
| `apps/web/src/app/api/dms/AGENTS.md` | Document Management System: upload (presign + confirm), download, versioning, parsing, soft-delete/restore, and bulk operations. Every route |
| `apps/web/src/app/api/form-engine/AGENTS.md` | Ga10Forms authoring engine API: workbench forms, reusable components, catalogs, drafts, submission/resolution, AI authoring, files, and expo |
| `apps/web/src/app/api/portal/AGENTS.md` | All Beneficiary Portal v2 REST endpoints. Every Route Handler here uses `withPortalAuth` (authenticated) or has its own public guard. |
| `apps/web/src/app/api/reports/AGENTS.md` | Reports module HTTP surface: template authoring, datasource resolution, async |
| `apps/web/src/app/api/sync/AGENTS.md` | Offline **Sync v2** transport: clients push local mutations and pull server changes, with conflict detection and resolution. Every route is  |
| `apps/web/src/app/api/translations/AGENTS.md` | Translation Manager admin API: translation keys, languages, version history, import/export, settings, and AI-assisted translation/tone. Ever |
| `apps/web/src/components/address-book/AGENTS.md` | The create/edit contact form and the modal shell that hosts it for the `address-book` route. |
| `apps/web/src/components/AGENTS.md` | Cross-feature React components. A component used by only one route is co-located in |
| `apps/web/src/components/ai/AGENTS.md` | Home for cross-feature, AI-facing React components. This is a namespace directory: the |
| `apps/web/src/components/ai/assistant/AGENTS.md` | A floating, role-aware conversational assistant mounted app-wide in the authenticated |
| `apps/web/src/components/ai/styling/AGENTS.md` | Renders the **`style` action card** for the Global AI Assistant. The card is |
| `apps/web/src/components/alerts/AGENTS.md` | Reusable form, detail and recipient-picker components for the alerts admin module, |
| `apps/web/src/components/AppShell/AGENTS.md` | The keystone layout for every authenticated page. `index.tsx` exports |
| `apps/web/src/components/auth/AGENTS.md` | Shared component library for the four unauthenticated auth screens |
| `apps/web/src/components/beneficiaries/AGENTS.md` | Reusable form-engine wrapper, catalog hook and presentational helpers for the |
| `apps/web/src/components/bug-reporter/AGENTS.md` | A floating "report a bug" widget mounted app-wide in the authenticated shell. It captures |
| `apps/web/src/components/catalog/AGENTS.md` | UI pieces for the `admin/catalogs` workbench: bulk export, CSV import wizard, and a multi-locale translation editor. |
| `apps/web/src/components/CommandPalette/AGENTS.md` | This directory holds **only** the client-safe navigation dataset for the palette. The |
| `apps/web/src/components/ConfirmActionDialog/AGENTS.md` | Shared, **domain-agnostic** modal to confirm any critical/destructive action |
| `apps/web/src/components/consent/AGENTS.md` | Self-contained components for the consent module, ported from the prototype's `screens-*` |
| `apps/web/src/components/databrowser-ui/AGENTS.md` | Shared bespoke `.g-*` primitives for the **DataBrowser + Library redesign** |
| `apps/web/src/components/DataBrowser/AGENTS.md` | Reused by every list screen: beneficiaries, admin/users, DMS, admin/logs, admin/audit, bug-reports. |
| `apps/web/src/components/dms/AGENTS.md` | PrimeReact-based UI pieces for the document management store (`/dms` route + the beneficiary Documents tab). All API access goes through `@/ |
| `apps/web/src/components/ForbiddenView/AGENTS.md` | Single component `index.tsx` exporting `ForbiddenView({ title?, message?, actionLabel?, |
| `apps/web/src/components/form-engine/AGENTS.md` | > Form Engine is Gallium's form-authoring studio. This directory holds the React |
| `apps/web/src/components/forms/AGENTS.md` | Renders a `FormField[]` schema (defined in `@ga10/shared/types/forms`) as a working |
| `apps/web/src/components/Ga10Upload/AGENTS.md` | Single component `Ga10Upload.tsx` exporting `Ga10Upload({ meta?, onDone? })` plus the |
| `apps/web/src/components/LanguageSelector/AGENTS.md` | Single component `index.tsx` exporting `LanguageSelector()`. Compact globe-icon dropdown |
| `apps/web/src/components/library/AGENTS.md` | All client UI for the staff-facing knowledge/resource library. The route shells |
| `apps/web/src/components/modal/AGENTS.md` | > Modal Forms turns every add/edit form into a dialog rendered over its list, |
| `apps/web/src/components/NotificationBell/AGENTS.md` | The topbar bell: unread badge + dropdown panel of recent notifications. |
| `apps/web/src/components/notifications/AGENTS.md` | The shared read-only modal that shows a single notification's full detail. |
| `apps/web/src/components/offices/AGENTS.md` | Reusable form + presentational components for the offices admin module. Consumed by |
| `apps/web/src/components/portal/AGENTS.md` | Portal-specific component library. All components here are scoped to the Beneficiary Portal v2 and use portal CSS custom properties exclusiv |
| `apps/web/src/components/RecentItems/AGENTS.md` | Single component `RecentItems.tsx` exporting `RecentItems({ emptyMessage?, clearLabel?, |
| `apps/web/src/components/reports/AGENTS.md` | > Client UI for the **reports module**: the visual **Report Designer** (canvas studio), the report **wizard**, datasource **data-builder**,  |
| `apps/web/src/components/tracking/AGENTS.md` | Thin Client Components that mount a tracking hook inside the authenticated shell. Each returns `null` — the hook owns all side effects. No U |
| `apps/web/src/components/ui/AGENTS.md` | Cross-feature low-level UI primitives. |
| `apps/web/src/components/UserAvatar/AGENTS.md` | Single component `index.tsx` exporting `UserAvatar({ user, size? })`. Renders the user's |
| `apps/web/src/components/users/AGENTS.md` | Chrome-agnostic form bodies for the `admin/users` module. Each renders only fields + a submit row (no page header, no dialog chrome), so the |
| `apps/web/src/context/AGENTS.md` | React context providers — app-wide client state that does not belong in a server store. |
| `apps/web/src/hooks/AGENTS.md` | Cross-cutting React hooks reused across features. A hook used by only one feature does |
| `apps/web/src/i18n/AGENTS.md` | next-intl request-side configuration. |
| `apps/web/src/lib/AGENTS.md` | Client-side libraries — browser-safe code shared across components and hooks. |
| `apps/web/src/lib/data/AGENTS.md` | The `dataRepository` (ADR-007) — the SINGLE client-side access point for the 13 |
| `apps/web/src/server/AGENTS.md` | **SERVER-ONLY** — never imported from a `'use client'` file. Next.js + Node.js only. |
| `apps/web/src/server/ai/AGENTS.md` | **SERVER-ONLY** — never imported from a `'use client'` file. The AI key |
| `apps/web/src/server/auth/AGENTS.md` | **SERVER-ONLY** — never imported from a `'use client'` file. Node.js crypto + `jose`. |
| `apps/web/src/server/crypto/AGENTS.md` | **SERVER-ONLY** — never imported from a `'use client'` file. Node.js crypto only. |
| `apps/web/src/server/db/AGENTS.md` | **SERVER-ONLY** — never imported from a `'use client'` file. |
| `apps/web/src/server/http/AGENTS.md` | **SERVER-ONLY** — never imported from a `'use client'` file. Next.js App Router only. |
| `apps/web/src/server/mailer/AGENTS.md` | **SERVER-ONLY** — never imported from a `'use client'` file. nodemailer + SMTP. |
| `apps/web/src/server/queues/AGENTS.md` | **SERVER-ONLY** — never imported from a `'use client'` file. BullMQ producers only. |
| `apps/web/src/server/reports/AGENTS.md` | Server-side reports module. Handles PDF/DOCX generation, PKI signing, scheduled broadcasting, whitelisted Prisma queries for datasources, pu |
| `apps/web/src/server/repositories/AGENTS.md` | **SERVER-ONLY** — never imported from a `'use client'` file. |
| `apps/web/src/server/repositories/form-engine/AGENTS.md` | > Data-access layer for the rebuilt Form Engine. One repository per `fe_*` |
| `apps/web/src/server/scan/AGENTS.md` | Pluggable virus-scanning and magic-byte validation for the Library Direct File |
| `apps/web/src/server/schema-studio/AGENTS.md` | **SERVER-ONLY** — never imported from a `'use client'` file. |
| `apps/web/src/server/services/AGENTS.md` | **SERVER-ONLY** — never imported from a `'use client'` file. |
| `apps/web/src/server/services/form-engine/AGENTS.md` | > Server-side domain services for the rebuilt Form Engine (Phase 2b). |
| `apps/web/src/server/storage/AGENTS.md` | `Storage` adapter for the DMS. MinIO across all tiers (dev + prod). |
| `apps/web/src/server/system-settings/AGENTS.md` | **SERVER-ONLY** — never imported from a `'use client'` file. |
| `apps/web/src/server/utils/AGENTS.md` | **SERVER-ONLY** — never imported from a `'use client'` file. |
| `apps/web/src/workers/AGENTS.md` | Web Worker entry points. These modules run in a Worker/SharedWorker scope, **not** |
| `apps/worker/AGENTS.md` | Background-job runner and WebSocket gateway. Separate Node.js process from `apps/web`. |
| `packages/mcp-runtime/AGENTS.md` | Runtime MCP (Model Context Protocol) server exposed at `GET /mcp` + `POST /mcp/messages` over SSE. Mounted by `apps/worker/src/mcp-runtime.t |
| `packages/mcp/AGENTS.md` | `@ga10/mcp` — the Model Context Protocol server for the Gallium platform. It exposes |
| `packages/shared/AGENTS.md` | Types and Zod schemas shared across `apps/web` and `apps/worker`. |
| `scripts/ai-start/AGENTS.md` | Backs `pnpm ai:start` (entry: `scripts/ai-start.mjs`): a self-contained, |
<!-- DOCS:AUTO:END agents-md-inventory -->

<!-- DOCS:AUTO:START rules-inventory -->
<!-- regenerated by `pnpm docs:generate` — do not edit between AUTO markers -->

### `.claude/rules/` inventory

Total: 14 globbed rules.

| Rule | Heading | Glob count |
|---|---|---|
| `ai-service` | AI Service Layer Rules | 3 |
| `auth-acl` | Auth & ACL Rules | 7 |
| `data-layer` | Data Layer Rules (Client) | 3 |
| `forms-engine` | Form Engine Rules | 4 |
| `i18n` | i18n Rules | 3 |
| `prisma` | Prisma Rules | 3 |
| `prompts-confirmation` | Prompts & Confirmation Minimization | 0 |
| `react-patterns` | React Patterns | 4 |
| `security` | Security Rules (OWASP Top 10 aligned) | 4 |
| `server-layer` | Server Layer Rules | 3 |
| `storage` | Storage (DMS) Rules | 3 |
| `testing` | Testing Rules | 6 |
| `versioning` | Versioning Rules | 12 |
| `worker` | Worker Rules | 2 |
<!-- DOCS:AUTO:END rules-inventory -->

<!-- DOCS:AUTO:START skills-inventory -->
<!-- regenerated by `pnpm docs:generate` — do not edit between AUTO markers -->

### `.claude/skills/` inventory

Total: 32 skills.

| Skill | Description |
|---|---|
| `add-ai-capability` | Add a new AI-powered capability (suggest, validate, chat, agent task). |
| `add-ai-prompt-template` | Use when adding a new versioned AI prompt template (Anthropic Claude or OpenAI) wired through Langfuse. Complements `add-ai-capability` (workflow entry point) and `build-agent-task |
| `add-anonymize-job` | Use when adding a PII anonymization job for GDPR-compliant redaction of beneficiary documents (text + HTML). Triggers on 'redact PII', 'anonymize a document', 'GDPR redaction job', |
| `add-api-endpoint` | Add a single REST API endpoint (Route Handler). |
| `add-background-job` | Add a background job (BullMQ producer + worker consumer). |
| `add-casper-import` | Import the Casper ETL dump into the local dev PostgreSQL with idempotent seed. Use when you need a realistic demo dataset (beneficiaries, documents, notes, audit trail) in dev, or  |
| `add-ga10forms-schema` | Use when designing or migrating a Ga10Forms runtime schema for a new entity (`FormField[]`) or amending an existing one. Triggers on 'new Ga10Forms schema for X', 'add a form defin |
| `add-ocr-job` | Use when adding an OCR background job (Tesseract.js) with antivirus pre-scan (clamdjs) and MinIO storage of the extracted text. Triggers on 'add OCR for X', 'extract text from uplo |
| `add-pdf-parse-job` | Use when adding a document parser that extracts structured JSON from PDF/DOCX/XLSX uploads (text + tables + sheets). Triggers on 'parse a document', 'extract text from PDF', 'parse |
| `add-pdf-template` | Use when adding a new server-rendered PDF template to the worker (certificates, attestations, receipts, ID cards). Triggers on requests like 'create a new PDF template', 'add a gen |
| `add-portal-page` | Use when adding a new page (or whole module) under the Beneficiary Portal at `/portal/*`. Triggers on 'add a portal page for X', 'expose Y to beneficiaries', 'new /portal/<module>' |
| `add-prisma-migration` | Add a Prisma migration safely (schema change, rename, drop). |
| `add-translation-key` | Add a translation key (or set of keys) and propagate to all languages. |
| `add-websocket-event` | Add a typed WebSocket event (server emit + client consume) using raw `ws`. |
| `add-whisper-job` | Use when adding an audio transcription job (OpenAI Whisper API) — beneficiary interview recordings, voice notes, call center audio. Triggers on 'transcribe audio', 'add Whisper job |
| `ai-styling-assistant` | Use when the user asks the Global AI Assistant to change colors, branding, the staff theme, the login screen, or the beneficiary portal look. Triggers on intents like "cambia los c |
| `build-agent-task` | Build a new multi-step LLM agent task (Anthropic tool use loop with `@anthropic-ai/sdk@0.96`) that calls typed Zod tools and terminates on `stop_reason: end_turn`. Project-specific |
| `convert-form-to-modal` | Convert a standalone add/edit form page into the Modal Forms pattern (intercepting + parallel routes, `@modal` slot). |
| `debug-offline-sync` | Use when diagnosing the offline sync state of a single user (and optional device) — pending mutations, Dexie tables, OPFS files, serwist SW registration, last successful sync times |
| `docker-dev-reset` | Reset the local dev stack (Postgres + Redis + MinIO) to a known-clean state and re-seed it. Project-specific because it knows the container names (`ga10-postgres`, `ga10-redis`, `g |
| `document-module` | Create or refresh the AGENTS.md for any directory — a module that lacks one, an existing one that has drifted from reality, or a dir that `new-module` / `new-composite-module` just |
| `first-time-contributor` | Use when onboarding a new developer to Gallium from a clean clone, or when the local environment is broken and needs to be rebuilt. Triggers on 'set up the project', 'get the dev e |
| `new-composite-module` | Scaffold a whole feature module with a PARENT entity plus a 1-N CHILD entity end-to-end (DB → API → pages → nav → i18n → ACL), cloning the rich `beneficiaries` module. Use when the |
| `new-field-type` | Add a new field type to the Ga10Forms engine. Use when the user wants a new input type (e.g. signature, color picker). |
| `new-module` | Add a new feature module (entity domain) end-to-end across the stack. |
| `new-page` | Add a new page (route) to the Next.js App Router. Use when the user asks to add a new screen or feature page. |
| `read-sentry-issue` | Triage a Sentry issue with full project-stack context (Next.js 15 App Router + React 19 + Prisma 6 + worker + raw `ws`). Project-specific because it knows where to look in this mon |
| `rebrand-platform` | Re-brand the platform — change colors, logo, favicon, platform name, or theme presets. Use when the user asks to re-brand, white-label, change the look, swap the logo, or adjust th |
| `refactor-knip-deps` | Remove dead dependencies reported by `knip` (the project ships `knip.json` at the root and a `pnpm knip` script). Project-specific because it knows the monorepo layout (`apps/web`, |
| `understand-module` | Quickly produce a one-page map of an existing module — files, entry points, data flow, public API, risks, tests, owner. Project-specific because it knows the monorepo layout, the A |
| `versioning-platform` | Understand and extend the platform versioning system (version.txt, auto-bump on merge to master, /api/version, CHANGELOG.md + vX.Y.Z tags + GitHub Releases). Use when changing vers |
| `write-adr` | Use when making a non-trivial architectural decision that future maintainers will need to understand — auth changes, schema splits, library swaps, deployment topology, irreversible |
<!-- DOCS:AUTO:END skills-inventory -->

## Related documents

- The why behind the structure → [`technical-domain.md`](./technical-domain.md)
- The product the code serves → [`business-domain.md`](./business-domain.md)
