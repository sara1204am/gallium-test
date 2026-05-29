# AGENTS.md — Translation Manager module

**Tier:** 3 (admin, AI-heavy, business-critical for every release).
**Casbin resource:** `translations:*`.
**Default roles with access:** admin, developer.
**i18n prefix:** `translationManager.*`.

## Scope

End-to-end authoring environment for every user-visible string in Gallium-10.
Replaces the legacy `/admin/i18n` flat-table editor (whose `translation` DB
table is now renamed to `form_engine_translation` and reserved for form-engine
runtime chrome). The module owns the draft → publish → JSON-sync workflow,
version history, AI generation/validation, glossary, shared translations,
import/export, and onboarding.

## Routes owned

API (admin-gated):
- `GET/POST /api/translations/keys` — list / create.
- `GET/PUT/DELETE /api/translations/keys/[id]` — detail / update / delete.
- `POST /api/translations/keys/bulk-delete`
- `GET /api/translations/keys/check-unique`
- `GET/POST /api/translations/languages`, `PATCH/DELETE …/[id]`
- `GET /api/translations/versions`, `POST …/publish`, `GET …/diff`,
  `POST …/[id]/restore`, `POST …/[id]/retry-sync`
- `GET /api/translations/history`
- `GET/POST /api/translations/notifications`
- `GET /api/translations/settings`, `PUT …/settings`
- `GET/POST/PATCH/DELETE /api/translations/glossary[/…]`
- `POST /api/translations/glossary/ai-build`,
  `GET /api/translations/glossary/build/[batchId]`,
  `POST /api/translations/glossary/build/[batchId]/apply`
- `GET /api/translations/ai-reports`, `GET …/[id]`, `POST …/run/[checkType]`
- `POST /api/translations/import/analyze`, `POST …/import/apply`
- `GET /api/translations/export`
- `POST /api/translations/ai/generate`, `…/suggest`, `…/validate`,
  `…/explain`, `…/describe`, `…/namespace`, `…/detect-shared`,
  `…/smart-merge`, `…/batch-translate`, `…/job/[id]`
- `GET /api/translations/docs` — internal MDX docs feed for DocsSidebar.

Pages:
- `/admin/translations` — main dashboard (table + side panel + modals).
- `/admin/translations/languages` — language admin.
- `/admin/translations/versions` — version history + diff + retry-sync.
- `/admin/translations/history` — global history of changes.
- `/admin/translations/shared` — shared translation groups.
- `/admin/translations/glossary` — domain dictionary.
- `/admin/translations/ai-reports` — AI check reports list.
- `/admin/translations/settings` — module-wide settings.
- `/admin/translations/fill` — flashcard fill-in mode.
- `/admin/translations/review` — translate & review queue.

## Data model

Nine Prisma tables (all prefixed `translation_*`):

- `translation_key` — canonical row per keyPath, status, tags, owner.
- `translation_value` — per-(key, lang) draft/published values.
- `translation_language` — active languages, base flag, plurals metadata.
- `translation_version` + `translation_version_snapshot` — versioned snapshots.
- `translation_history` — append-only audit log of every save.
- `translation_shared_group` + `translation_shared_member` — shared groups.
- `translation_glossary_entry` + `translation_glossary_change` — domain dict.
- `translation_ai_batch`, `translation_ai_report`, `translation_ai_finding` — AI jobs and check reports.
- `translation_notification` — in-app notifications (sync OK / failed, etc.).
- `translation_module_settings` — singleton row (bootstrap flag, AI context).

See `apps/web/prisma/schema.prisma` + the dedicated migration
`20260524*_translation_manager_rebuild`.

## Key services

All under `apps/web/src/server/services/translations/`:

- `bootstrap.service.ts` — one-shot import from `messages/*.json`.
- `keys.service.ts` — CRUD + bulk operations on keys.
- `languages.service.ts` — language admin + coverage stats.
- `versions.service.ts` — publish, restore, retry sync.
- `history.service.ts` — read-only history listing.
- `shared.service.ts` — shared groups + member operations.
- `glossary.service.ts` — entries + AI build.
- `import.service.ts` / `export.service.ts` — JSON / ZIP I/O.
- `settings.service.ts` — singleton settings row.
- `notifications.service.ts` — in-app notification queue.
- `sync.service.ts` — JSON file writer (called by worker).
- `docs.service.ts` — reads MDX docs for the sidebar.
- `ai-reports.service.ts` — AI check reports CRUD.
- `ai/` — unified AI helper (`ai-client.ts`), prompts (`prompts.ts`),
  per-capability services (`generate`, `suggest`, `validate`, `explain`,
  `describe`, `namespace`, `detect-shared`, `smart-merge`, `batch-translate`,
  `tone-check`).

## AI integration

- Provider: the app-wide unified, provider-agnostic client (`@/server/ai`),
  OpenAI-compatible against `AI_BASE_URL`/`AI_KEY`/`AI_MODEL`. Any provider/model
  works (OpenAI, deepseek, local, …) with no code change — never hardcode a
  vendor here.
- Helper: `services/translations/ai/ai-client.ts` — `callAi()` wraps the unified
  `llm()` client and parses JSON via `extractJson()`; `isAiConfigured()` gates
  the 503 path. Model is `AI_MODEL` (not a per-settings value). Server-only.
- Prompts: `services/translations/ai/prompts.ts` — every prompt is a pure
  function returning a `{system, user}` pair. Easy to audit and unit-test.
- Confidence scoring: every response includes `confidence: number (0–1)`.
- Context priming: global app context from `translation_module_settings.aiContext`
  plus matching glossary entries are inlined into every prompt.

## BullMQ queue

- Queue name: `translation-ai`.
- Worker: `apps/worker/src/jobs/translation-ai.job.ts` (dispatcher pattern).
- Job kinds:
  - `post-publish-sync` — writes `messages/<lang>.json` after a publish.
  - `batch-translate` — fills missing values for a target language.
  - `bulk-review` — runs validate on a key set, persists `ai_batch` rows.
  - `detect-shared` — clusters candidates, persists for `ReviewCandidatesWizard`.
  - `tone-check` — full-language tone sweep, produces an `ai_report`.
  - `ai-report-run` — generic dispatcher for the AI Reports menu.
- Cleanup: `apps/worker/src/scheduler/translation-version-prune.ts` —
  daily, drops snapshots older than `VERSION_RETENTION_DAYS` (default 365).

## Critical files

Module entry points:
- `page.tsx` — dashboard gate (BootstrapGate or TranslationsClient).
- `_components/BootstrapGate.tsx` — full-page spinner while bootstrap runs.
- `_components/TranslationsClient.tsx` — owns URL state, modals, view-mode.
- `_components/edit-panel/EditPanel.tsx` — the central editor surface (~1200 LOC).
- `_components/table/KeyTable.tsx` — the main key table.
- `_components/tree/NamespaceTreeView.tsx` — alternate hierarchical view.
- `_components/dashboard/CompletionDashboard.tsx` — coverage rings header.
- `_components/modals/DocsSidebar.tsx` — reads `/api/translations/docs`.
- `_components/onboarding/OnboardingWizard.tsx` — first-run walkthrough.
- `_components/onboarding/storage.ts` — single source of truth for onboarding
  + spotlight localStorage flags. Master kill switch
  `ga10_tm_onboarding_suppressed='true'` (set by "Skip setup", honoured by both
  the gate and the spotlight provider; also used to suppress overlays in E2E).
- `_components/table/MobileKeyCards.tsx` — compact per-key card list shown at
  ≤767px in place of the desktop `KeyTable` (`.tm-table-mobile-cards`).
- `_components/table/CodeCopyCell.tsx` — desktop-only copyable `Code` column.
- `_components/modals/ConfirmDialog.tsx` — generic, frozen confirmation modal
  (translated strings passed in). Replaces all `window.confirm` in the module.
- `translations.css` — module-scoped CSS variables (`--tm-*`) plus the shared
  structural classes every route consumes: `.tm-hscroll` (contain wide tables),
  `.tm-tabs` (mobile-scrollable tab bar), `.tm-table-desktop`/`.tm-table-mobile-cards`,
  `.tm-card`/`.tm-card-list`/`.tm-card-row`, `.tm-page-header`/`.tm-action-row`,
  `.tm-modal-panel` (centred Dialog sizing + mobile-fullscreen). All overlays are
  centred **modals** (PrimeReact `Dialog`) — no slide-in side panels.

E2E: `e2e/translation-manager-audit.spec.ts` is the route/responsive/a11y
regression gate (desktop + mobile 375×812 matrix, no-500 / no-overflow / axe).

## Workflows

### Draft → Publish → Sync
1. Editor saves a value via `PUT /api/translations/keys/[id]` (status `DRAFT`).
2. Optimistic lock via `updatedAt` returns 409 on conflict.
3. `POST /api/translations/versions/publish` promotes drafts, snapshots them
   into `translation_version_snapshot`, enqueues `post-publish-sync`.
4. Worker writes `messages/<lang>.json` per active language, emits
   `tm:sync` over WS, persists a `translation_notification` row.

### Import → Diff → Apply
1. `POST …/import/analyze` parses uploaded JSON, returns a diff (added /
   modified / removed) without persisting.
2. UI shows the diff in the `ImportWizard`.
3. `POST …/import/apply` writes the chosen rows as drafts.

### AI batch → Review → Persist
1. UI calls `POST …/ai/batch-translate` (or another AI endpoint).
2. Service queues a job and returns `{ batchId, jobId }`.
3. Worker fills `translation_ai_batch` with proposed values.
4. UI polls `GET …/ai/job/[id]`; on completion, opens
   `AIBulkReviewDialog` / `ReviewCandidatesWizard`.
5. Approved rows persist via the regular key endpoints.

## Rules to follow when editing

- `.claude/rules/prisma.md` — every Prisma access goes through a Repository
  or a Service; never `prisma.*` directly in API routes.
- `.claude/rules/server-layer.md` — `src/server/services/translations/**`
  must not import from `src/lib/**` or React.
- `.claude/rules/i18n.md` — every user-visible string uses `useTranslations`
  from next-intl. The module's i18n prefix is `translationManager.*`.
- `.claude/rules/auth-acl.md` — all admin routes use `withAuth(..., { roles: [...] })`.
- `.claude/rules/react-patterns.md` — client components are `'use client'`
  and live under `_components/`.

## Skills

- `add-api-endpoint` — new REST endpoint.
- `add-translation-key` — new user-visible string.
- `add-prisma-migration` — schema change in this module's tables.
- `add-background-job` — new BullMQ job kind on the `translation-ai` queue.
- `add-ai-capability` — new prompt / new AI feature.

## Open questions / future work

- The legacy `/api/i18n` GET endpoint reads the latest snapshot for next-intl
  runtime fallback — verify cache busting interplay with HMR in dev.
- ICU plural form edits in the Edit panel are textareas; a dedicated picker
  could simplify the `{count, plural, ...}` syntax.
- Tone consistency check currently samples 40 keys per language — make the
  sample size configurable per check.
- Multi-tenant scoping is not applied (module is global-admin); revisit if
  tenant-scoped translation overlays are introduced.
