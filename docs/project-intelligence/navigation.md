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

Total: 22 files. Generated from the filesystem walk.

| Path | First line |
|---|---|
| `AGENTS.md` | A single Next.js 15 full-stack application plus a separate Node worker process. Offline-first PWA, AI-first UX, beneficiary-centric domain. |
| `apps\web\AGENTS.md` | Next.js 15 App Router app. Full-stack: SSR + Route Handlers + Prisma + AI. |
| `apps\web\src\AGENTS.md` | Source-tree root for the Next.js app. See parent `apps/web/AGENTS.md` for build |
| `apps\web\src\app\AGENTS.md` | Next.js 15 App Router: pages, layouts, Route Handlers, Server Actions. |
| `apps\web\src\components\AGENTS.md` | Cross-feature React components. A component used by only one route is co-located in |
| `apps\web\src\components\form-engine\AGENTS.md` | > Form Engine is Gallium's form-authoring studio. It **supersedes Form Builder v3** — the v3 `FormBuilderEditor.tsx` / `BlockEditor.tsx` wer |
| `apps\web\src\components\forms\AGENTS.md` | Renders a `FormField[]` schema (defined in `@ga10/shared/types/forms`) as a working form. The renderer is the single integration point used  |
| `apps\web\src\components\modal\AGENTS.md` | > Modal Forms turns every add/edit form into a dialog rendered over its list, |
| `apps\web\src\components\reports\AGENTS.md` | > Client UI for the **reports module**: the visual **Report Designer** (canvas studio), the report **wizard**, datasource **data-builder**,  |
| `apps\web\src\context\AGENTS.md` | React context providers — app-wide client state that does not belong in a server store. |
| `apps\web\src\hooks\AGENTS.md` | Cross-cutting React hooks reused across features. A hook used by only one feature does |
| `apps\web\src\i18n\AGENTS.md` | next-intl request-side configuration. |
| `apps\web\src\lib\AGENTS.md` | Client-side libraries — browser-safe code shared across components and hooks. |
| `apps\web\src\server\AGENTS.md` | **SERVER-ONLY** — never imported from a `'use client'` file. Next.js + Node.js only. |
| `apps\web\src\server\reports\AGENTS.md` | Server-side reports module. Handles PDF/DOCX generation, PKI signing, scheduled broadcasting, whitelisted Prisma queries for datasources, pu |
| `apps\web\src\server\scan\AGENTS.md` | Pluggable virus-scanning and magic-byte validation for the Library Direct File |
| `apps\web\src\server\services\form-engine\AGENTS.md` | > Server-side domain services for the Form Engine. |
| `apps\web\src\server\storage\AGENTS.md` | `Storage` adapter for the DMS. MinIO across all tiers (dev + prod). |
| `apps\worker\AGENTS.md` | Background-job runner and WebSocket gateway. Separate Node.js process from `apps/web`. |
| `packages\mcp-runtime\AGENTS.md` | Runtime MCP (Model Context Protocol) server exposed at `GET /mcp` + `POST /mcp/messages` over SSE. Mounted by `apps/worker/src/mcp-runtime.t |
| `packages\mcp\AGENTS.md` | `@ga10/mcp` — the Model Context Protocol server for the Gallium platform. It exposes |
| `packages\shared\AGENTS.md` | Types and Zod schemas shared across `apps/web` and `apps/worker`. |
<!-- DOCS:AUTO:END agents-md-inventory -->

<!-- DOCS:AUTO:START rules-inventory -->
<!-- regenerated by `pnpm docs:generate` — do not edit between AUTO markers -->

### `.claude/rules/` inventory

Total: 13 globbed rules.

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
| `worker` | Worker Rules | 2 |
<!-- DOCS:AUTO:END rules-inventory -->

<!-- DOCS:AUTO:START skills-inventory -->
<!-- regenerated by `pnpm docs:generate` — do not edit between AUTO markers -->

### `.claude/skills/` inventory

Total: 27 skills.

| Skill | Description |
|---|---|
| `add-ai-capability` | Add a new AI-powered capability (suggest, validate, chat, agent task). |
| `add-api-endpoint` | Add a single REST API endpoint (Route Handler). |
| `add-background-job` | Add a background job (BullMQ producer + worker consumer). |
| `add-prisma-migration` | Add a Prisma migration safely (schema change, rename, drop). |
| `add-translation-key` | Add a translation key (or set of keys) and propagate to all languages. |
| `add-websocket-event` | Add a typed WebSocket event (server emit + client consume) using raw `ws`. |
| `convert-form-to-modal` | Convert a standalone add/edit form page into the Modal Forms pattern (intercepting + parallel routes, `@modal` slot). |
| `new-agents-md` | Create a new AGENTS.md file for a directory that lacks one. |
| `new-field-type` | Add a new field type to the Ga10Forms engine. Use when the user wants a new input type (e.g. signature, color picker). |
| `new-module` | Add a new feature module (entity domain) end-to-end across the stack. |
| `new-module-agents-md` | Create the per-module AGENTS.md when a new module directory is added. Use right after the `new-module` skill scaffolds the directory. |
| `new-page` | Add a new page (route) to the Next.js App Router. Use when the user asks to add a new screen or feature page. |
| `rpt-0-cleanup` | [RPT-EPIC] Elimina el módulo de reportes legacy de forma segura. Lee .claude/reports-epic/phase-0-cleanup.md antes de ejecutar. |
| `rpt-1-foundation` | [RPT-EPIC] Scaffolding inicial del módulo de reportes: Prisma schema, estructura de carpetas, Casbin, i18n raíz, ENV vars. Lee .claude/reports-epic/phase-1-foundation.md. |
| `rpt-2-engine` | [RPT-EPIC] Motor de generación PDF/DOCX (frontend @react-pdf + backend BullMQ+Puppeteer), sistema PKI y motor de fórmulas. Fase más compleja — usar Opus. Lee .claude/reports-epic/p |
| `rpt-3-canvas` | [RPT-EPIC] Editor visual canvas nivel Figma/Tableau: dnd-kit, 10 tipos de elementos, undo/redo, live preview, data lineage, smart guides, rulers, zoom, multi-selección, keyboard sh |
| `rpt-4-data` | [RPT-EPIC] Data layer: datasource whitelist, validación Zod dinámica, Report as API, API Keys y reportes públicos. Lee .claude/reports-epic/phase-4-data.md. |
| `rpt-5-distribution` | [RPT-EPIC] Distribución: hook useReport, ReportButton/Viewer, suscripciones BullMQ cron, broadcasting masivo, email/webhook delivery. Lee .claude/reports-epic/phase-5-distribution. |
| `rpt-6-advanced` | [RPT-EPIC] Características avanzadas: marketplace de plantillas, historial de generados, reconocimiento IA Vision, panel PKI y monitor de cola. Lee .claude/reports-epic/phase-6-adv |
| `rpt-7-integration` | [RPT-EPIC] Integración aditiva con beneficiarios: 3 reportes de ejemplo seeded, queries whitelisted con row-level security, ReportButton en páginas existentes, verificador QR públi |
| `wiz-0-shell` | _(no description)_ |
| `wiz-1-static` | _(no description)_ |
| `wiz-2-internal` | _(no description)_ |
| `wiz-3-prisma` | _(no description)_ |
| `wiz-4-rest` | _(no description)_ |
| `wiz-5-ai` | _(no description)_ |
| `wiz-6-finish` | _(no description)_ |
<!-- DOCS:AUTO:END skills-inventory -->

## Related documents

- The why behind the structure → [`technical-domain.md`](./technical-domain.md)
- The product the code serves → [`business-domain.md`](./business-domain.md)
