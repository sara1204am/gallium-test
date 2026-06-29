# AGENTS.md — Translation Manager module

**Tier:** 3 (admin, AI-heavy, business-critical for every release).
**Casbin resource:** `translations:*`.
**Default roles with access:** admin, developer.
**i18n prefix:** `translationManager.*`.

## Scope

End-to-end authoring environment for every user-visible string in Gallium-10.
Replaces the legacy `/admin/i18n` flat-table editor (whose `translation` DB
table is now renamed to `form_engine_translation` and reserved for form-engine
runtime chrome). The module owns the draft → publish workflow, version history,
AI generation/validation, import/export, and onboarding.

**Runtime model (DB-first).** The app renders translations from the DB at
request time: `apps/web/src/i18n/request.ts` → `@/server/i18n/published-messages`
merges the latest PUBLISHED `snapshotData` **over** the committed
`messages/<locale>.json` **fallback** (Redis-cached `tm:published:db:<lang>`,
cleared on publish). **Publishing no longer rewrites `messages/*.json`** — they
are a build fallback only. On publish the worker broadcasts
`translations:published`; open tabs prompt a reload (`TranslationsRefreshBanner`)
and the browser mirrors the catalog into Dexie (`I18nCatalogCache` +
`GET /api/i18n/catalog`). Add new strings DB-first (New key → Publish).

## Routes owned

API (admin-gated):
- `GET/POST /api/translations/keys` — list / create.
- `GET/PUT/DELETE /api/translations/keys/[id]` — detail / update / delete.
- `POST /api/translations/keys/bulk-delete`
- `GET /api/translations/keys/check-unique`
- `GET/POST /api/translations/languages`, `PATCH/DELETE …/[id]`
- `GET /api/translations/versions`, `POST …/publish`, `GET …/diff`,
  `GET/POST …/[id]` (read/?), `POST …/[id]/restore`, `POST …/[id]/retry-sync`
- `GET /api/translations/published-version` — highest on-disk PUBLISHED version
  (no role gate; every dashboard client polls it to detect a publish + prompt reload).
- `GET /api/translations/history`, `POST …/[id]/revert`
- `GET /api/translations/settings`, `PUT …/settings`, `POST …/rerun-bootstrap`
- `POST /api/translations/import` (analyze), `POST …/confirm` (apply)
- `GET /api/translations/export`
- AI is a small route set — the per-capability calls were consolidated:
  - `POST /api/translations/ai/jobs` — single envelope endpoint, `{ kind, …payload }`
    where `kind ∈ {generate-batch, check-placeholders, check-tone, run-all-checks}`;
    returns `{ batchId, jobId }`. `GET …/jobs/[jobId]` polls status.
  - `GET/POST /api/translations/ai/check-tone/[lang]` (POST enqueues; GET reads the Redis tone cache).
  - `GET /api/translations/ai/batches/[id]` — staged batch (bulk-review candidates).
  - `GET /api/translations/ai/config` — AI-configured flag (gates the 503 path).
  - `GET /api/translations/ai/sync`.
  > NOTE: `EditPanel` still fetches `/api/translations/ai/explain-key/[id]`, but that
  > route file does not exist — dead client call, not a documented endpoint.
- `GET /api/translations/sync`
- `GET /api/translations/docs` — internal MDX docs feed (endpoint retained; the former `DocsSidebar` consumer was removed).

Pages (5-tab IA — `_components/TabsBar.tsx`):
- `/admin/translations` — Translations tab: main dashboard (table + side panel + modals).
- `/admin/translations/config` — Config tab: Languages + Settings sub-tabs
  (`_components/config/ConfigTabs.tsx`, `LanguagesTab.tsx`; Settings reuses
  `_components/settings/SettingsForm.tsx`).
- `/admin/translations/versions` — Versions tab: version history + diff + retry-sync.
- `/admin/translations/history` — History tab: global history of changes.
- `/admin/translations/flashcards` — Flashcards tab: language picker.
- `/admin/translations/flashcards/[lang]?mode=fill|review` — flashcard session
  (default `fill`). 404 unless lang is active and non-base.

Legacy redirect stubs (kept for bookmarks, `permanentRedirect`):
- `/admin/translations/languages` → `…/config`
- `/admin/translations/settings` → `…/config`
- `/admin/translations/fill/[lang]` → `…/flashcards/[lang]?mode=fill`
- `/admin/translations/review/[lang]` → `…/flashcards/[lang]?mode=review`

## Data model

Prisma tables (all prefixed `translation_*`):

- `translation_key` — canonical row per keyPath, status, tags, owner.
  Snapshot data stored as JSON in `translation_version.snapshotData`.
- `translation_value` — per-(key, lang) draft/published values.
- `translation_language` — active languages, base flag, plurals metadata.
- `translation_version` — versioned snapshots (full JSON), diffSummary, syncStatus.
- `translation_change` — append-only audit log of every save (was `translation_history` in earlier docs).

AI batches and the latest tone-check result live in Redis (no persistent tables).
- `translation_notification` — in-app notifications (sync OK / failed, etc.).
  Table exists + worker writes rows; there is currently NO `/api/translations/notifications`
  route or `notifications.service.ts` (consumer was removed).
- `translation_module_settings` — singleton row (bootstrap flag, AI context).

See `apps/web/prisma/schema.prisma`.

## Key services

All under `apps/web/src/server/services/translations/`:

- `bootstrap.service.ts` — one-shot import from `messages/*.json`.
- `keys.service.ts` — CRUD + bulk operations on keys.
- `languages.service.ts` — language admin + coverage stats.
- `versions.service.ts` — publish, restore, retry sync.
- `history.service.ts` — read-only history listing.
- `import.service.ts` / `export.service.ts` — JSON / ZIP I/O.
- `settings.service.ts` — singleton settings row.
- `sync.service.ts` — `reloadFromSource()` (JSON → DB non-destructive merge; manual).
  NOTE: the worker's `post-publish-sync` no longer writes `messages/*.json`; the
  app reads from the DB at request time (see Runtime model above).
- `docs.service.ts` — reads MDX docs for the sidebar.
- `ai/` — unified AI helper (`ai-client.ts`), prompts (`prompts.ts`),
  per-capability services (`generate`, `suggest`, `validate`, `explain-key`,
  `suggest-description`, `suggest-namespace`, `check-lengths`,
  `check-placeholders`, `check-tone`).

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
  is inlined into every prompt.

## BullMQ queue

- Queue name: `translation-ai`.
- Worker: `apps/worker/src/jobs/translation-ai.job.ts` (dispatcher pattern).
- Job kinds:
  - `post-publish-sync` — marks the version `syncStatus=COMPLETED`, broadcasts
    `translations:published`, and drops a bell notification per user. It does **not**
    write `messages/<lang>.json` anymore (the app reads the published catalog from the
    DB at request time; the JSON files are a committed build fallback only).
  - `generate-translations` — fills missing values for a target language (was `batch-translate`).
  - `apply-bulk-review` — persists an approved subset of a generate batch.
  - `check-placeholders` — placeholder-integrity audit (emits an `AI_CHECK_DONE` notification).
  - `check-tone` — full-language tone sweep; the latest result is cached in
    Redis (`tm:tone:<lang>`) and read back by `ToneConsistencyDialog`.
  - `run-all-checks` — fan-out of placeholders + lengths + tone per active lang.

## Critical files

Module entry points:
- `page.tsx` — dashboard gate (BootstrapGate or TranslationsClient).
- `_components/BootstrapGate.tsx` — full-page spinner while bootstrap runs.
- `_components/TranslationsClient.tsx` — owns URL state, modals, view-mode.
- `_components/edit-panel/EditPanel.tsx` — the central editor surface (~1200 LOC).
  Per-key history was extracted out of the panel body: a clock IconBtn in the panel
  header opens `_components/modals/KeyHistoryModal.tsx` (an `AppDialog` wrapping
  `KeyHistoryList`).
- `_components/edit-panel/KeyHistoryList.tsx` — per-key history list (rendered inside
  `KeyHistoryModal`, no longer inline in `EditPanel`).
- `_components/VariationsShowcase.tsx` — dev-only artboards (`VarDrawer`/`VarColumns`/
  `VarSplit`) of the EditPanel layout variations; imported lazily only by the
  `__design` route (see the `__design` section below). Not part of the production UI.
- `_components/table/KeyTable.tsx` — the main key table.
- `_components/tree/NamespaceTreeView.tsx` — alternate hierarchical view.
- `_components/dashboard/CompletionDashboard.tsx` — coverage rings header.
- `_components/modals/ConfirmDialog.tsx` — generic, frozen confirmation modal
  (translated strings passed in). Replaces all `window.confirm` in the module.
- `_components/table/MobileKeyCards.tsx` — compact per-key card list shown at
  ≤767px in place of the desktop `KeyTable` (`.tm-table-mobile-cards`).
- `_components/table/CodeCopyCell.tsx` — desktop-only copyable `Code` column.
- `translations.css` — module-scoped CSS variables (`--tm-*`) plus the shared
  structural classes every route consumes: `.tm-hscroll` (contain wide tables),
  `.tm-tabs` (mobile-scrollable tab bar), `.tm-table-desktop`/`.tm-table-mobile-cards`,
  `.tm-card`/`.tm-card-list`/`.tm-card-row`, `.tm-page-header`/`.tm-action-row`,
  `.tm-modal-panel` (centred Dialog sizing + mobile-fullscreen). All overlays are
  centred **modals** (PrimeReact `Dialog`) — no slide-in side panels.

E2E: `apps/web/e2e/translation-manager-audit.spec.ts` is the route/responsive/a11y
regression gate (desktop + mobile 375×812 matrix, no-500 / no-overflow / axe).

## Workflows

### Draft → Publish → Sync
1. Editor saves a value via `PUT /api/translations/keys/[id]` (status `DRAFT`).
2. Optimistic lock via `updatedAt` returns 409 on conflict.
3. `POST /api/translations/versions/publish` promotes drafts, snapshots them
   into `translation_version.snapshotData` JSON, enqueues `post-publish-sync`.
4. Worker marks the version `COMPLETED`, broadcasts `translations:published` over
   WS (clients prompt a reload), and drops a per-user bell notification. It does
   not rewrite `messages/*.json` (DB-first; see Runtime model).

### Import → Diff → Apply
1. `POST /api/translations/import` parses uploaded JSON, returns a diff (added /
   modified / removed) without persisting.
2. UI shows the diff in the `ImportWizard`.
3. `POST /api/translations/import/confirm` writes the chosen rows as drafts.

### AI batch → Review → Persist
1. UI calls `POST /api/translations/ai/jobs` with `{ kind: 'generate-batch', … }`.
2. The route queues a job and returns `{ batchId, jobId }`.
3. Worker writes proposed values to Redis under `tm:bulk-review:<batchId>`.
4. UI polls `GET /api/translations/ai/jobs/[jobId]`; on completion, opens
   `AIBulkReviewDialog`.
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
- Flags use `<Flag code height />` from `@/components/Flag`, never emoji — see the
  `components/AGENTS.md` Conventions note (flag emojis don't render on Windows).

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
- The middleware file (`apps/web/src/middleware.ts`) protects all `/admin/*` routes
  via JWT verification at the edge; no per-page auth check is needed. It stays on
  the Edge runtime — we keep the `middleware.ts` convention rather than Next 16's
  Node-only `proxy.ts` (see ADR-0044). Under Next 16 the file must live in `src/`
  with a `src/app` layout, or it silently won't run.

## v2 Fidelity Contract (Translation Manager redesign)

All UI changes originate from `tmp/translations_editor_v2/translations/app/*.jsx` + `tokens.css`.
When the HTML prototype and `translation-manager-spec.md` disagree, the HTML wins.

### Chrome layout (in-order stacking)

```
CompletionDashboard  ← single white card (no outer padded wrapper)
RecentlyEdited       ← inline chip strip (no card-style background)
TranslationsToolbar  ← two-row plain flex column (no sticky, no card wrapper)
KeyTable            ← custom CSS grid + sticky header + pinned footer (NOT PrimeReact DataTable)
NamespaceTreeView   ← custom recursive component (NOT PrimeReact TreeTable)
EditPanel           ← URL-driven centred Dialog (not side drawer)
MultiSelectToolbar  ← fixed-bottom dark pill (#1f2738, bottom:26px, fade-in)
```

### TranslationsToolbar rows

**Row 1:** search input + spacer + AI Checks ghost-btn + Export outline-btn + Import outline-btn +
Publish warm-orange-btn + New key primary-btn.
**Row 2:** status chips (All / Drafts / Incomplete / Needs review) + spacer + density IconBtn +
view toggle.
**No AIJobsProgress, no Tweaks trigger, no vertical divider** — the toolbar ref has none of
those. Tweaks state still flows through `useTweaks`/`useTweaksStore` so density, accent,
default view, and sidebar-collapsed keep applying globally, but the floating panel is
intentionally not mounted in the chrome (the v2 ref exposes Tweaks via the global topbar's
settings IconBtn, not in the module chrome).
**No namespace dropdown, no missing-lang dropdown** — those filters were driven by URL state
(`?namespace=`, `?missingLang=`) which is now ignored at the chrome level. `KeyTable`
reads `?search`, `?status`, `?needsReview` only.

### CompletionDashboard

Single white card. Left: overall CoverageRing (size 76) + per-language CoverageBars with base-chip.
Right: 2×2 stat tiles (Total keys / Drafts / AI-generated / Needs review), each tile is an
interactive `<button>` that applies the corresponding filter via `onFilterClick`. No outer
padded wrapper (the card sits flush in the page padding). No `AttentionChip` data pipeline
— the prototype has no attention chips in the dashboard.

### RecentlyEdited

Always-visible inline chip strip between the dashboard and the toolbar. Max 7 chips, each chip
is the leaf segment of the keyPath (e.g. `auth.login.submit` → chip text `submit`). Click
navigates to `?edit=<id>`. Collapsible toggle removed. Eyebrow icon: `history` (not `clock`).

### KeyTable

Custom CSS grid (root.jsx:142-198 in the v2 ref). Column track list:
`34px minmax(220px, 1.4fr) 110px repeat(3, minmax(150px, 1fr)) 96px 40px` →
checkbox · keyPath · code (mono, no copy button) · en · es · fr · status · row-actions.
Sticky header (top:0 z:3, surface-2 background). Row hover bg surface-2; selected bg
accent-tint. Footer pinned below the scroll: "Showing 1–N of {total} keys" + chevronLeft /
{page} / {totalPages} / chevronRight. Mobile (≤767px) renders `MobileKeyCards` (kept as an
intentional accessibility improvement).

### NamespaceTreeView

Custom recursive component (tree.jsx in the v2 ref). Folder nodes use indent
`12 + depth*22 px`, chevronRight rotates 90° when open (default open), layers icon in accent,
mono name, "N keys" count, hover bg surface-2. Leaves use indent `12 + depth*22 + 6 px`, a
7px dot, mono leaf (min-width 200), en value (truncated, text-2), per-non-base-language
presence pills (mono code, success-light if present / border-light if missing), a StatusTag,
and a kebab IconBtn that fades in on row hover. Card: surface, border, radius 14, shadow sm,
padding 10px 8px, scrolls internally. Loading: 7 tm-skeleton bars. Empty: centered
EmptyState (icon=tree).

### EditPanel

Header: "New key" / "Edit key" eyebrow (accent, uppercase 11.5/700) + StatusTag + the key path
in mono 15/500 + a helpCircle IconBtn that toggles an inline AI-tint callout (the
"Explain this key" affordance, fetched lazily from
`/api/translations/ai/explain-key/{id}`) + a close IconBtn. No clock IconBtn in the header;
the history modal is opened from `RowActionsMenu` in the table instead.

Body: metadata (key path, code, description) → translate-from-English banner → language
underline tabs → `ValueEditor` (one per language) → cross-language validation section. The
v2 ref has no "Context breadcrumb" re-displaying the key path in the body, and no
preview-iframe eye button on the tab strip — both were removed in the v2 fidelity pass.
No `PreviewIframeDialog` mount, no `useEffect` fetching `/api/translations/settings` for
preview URL. The `onOpenHistory` prop is gone from `EditPanelProps`.

### ValueEditor

Badge row (StatusTag + AIBadge), textarea with shimmer overlay while generating, meta row
("{pct}% of base length · {inferredUiType}" in success/warning/danger color, "{n} chars",
then a "Generate" Btn and a "Suggestions" Btn for non-base languages), and a warning panel
below the meta row when placeholders differ from the base. No inline "Placeholder mismatch
vs EN" badge in the row. No EN reference card below the textarea — the base value is
already surfaced in the "Translate from English" banner and the optional `ExplainKeyOverlay`
callout. Generates and Suggestions are disabled with explanatory title in create mode.

### Tweaks

`TweaksHost` and `useTweaksStore` remain in the codebase (future v3 mount point) but the
floating panel is intentionally not rendered anywhere in the Translation Manager chrome.
The store still drives `--tm-accent` on `:root`, `data-density` on `.tm-root`, and
`defaultView` / `collapsed` persistence — so the runtime behavior is preserved; only the
trigger UI is gone.

### Tone unification

`ToneConsistencyDialog` deleted. Tone is category #6 inside `AIChecksModal` (tab index 4).
`AIChecksModal` owns the per-language tone sub-menu and the Redis tone-cache polling.
`AIChecksMenu` (toolbar) opens `AIChecksModal` at the tone tab via `onOpenAIChecks(4)`.

### Docs removal

`DocsSidebar` and its mount in `TranslationsClient` deleted. `/api/translations/docs`
endpoint stays (used by other consumers if any).

### `__design` route

`apps/web/src/app/(dashboard)/admin/translations/__design/page.tsx` is the only authorized
location to render the prototype's `VarDrawer`/`VarColumns`/`VarSplit` artboards. Dev-only:
`notFound()` when `NODE_ENV === 'production'`. Not part of the production spec.
