# Dashboard Builder module (`/` home)

A personalizable, widget-based dashboard that **replaces the home page** at `/`. Users create multiple
dashboards (tabs), add/arrange/configure widgets (KPIs, lists, charts, an activity feed, and AI-generated
custom widgets), and reorder both tabs and widgets via drag-and-drop. Faithful port of the approved prototype
in `tmp/dashboard/` — the module CSS reproduces it 1:1, scoped under `.dashb`.

The route file lives at `app/(dashboard)/page.tsx`; all the implementation lives in this `_home/` sibling
directory (underscore-prefixed so it is NOT itself a route).

## Structure

```
(dashboard)/
├── page.tsx                       # RSC guard: presence-only ga10_token cookie check → redirect('/login'),
│                                  #   else renders <DashboardClient/>.
└── _home/
    ├── dashboard.css              # ALL module styles, scoped under `.dashb`; dark mode via
    │                              #   `[data-mode="dark"] .dashb`. Imported by DashboardClient.
    ├── components/
    │   ├── DashboardClient.tsx    # 'use client' KEYSTONE orchestrator — owns ALL state: active dashboard,
    │   │                          #   view/edit mode, mobile detection, the modal state machine, community
    │   │                          #   catalog. Wires hooks + grid + tabs + head + every modal. Toast feedback
    │   │                          #   via the app-wide ToastContext.
    │   ├── PageHead.tsx           # breadcrumbs, title/subtitle, autosave indicator, settings button,
    │   │                          #   Add-widget button (edit only), View/Edit SelectButton.
    │   ├── DashboardTabs.tsx      # horizontal tab strip; dnd-kit horizontal reorder (desktop only), inline
    │   │                          #   rename, per-tab kebab menu (Rename/Edit/Duplicate/Delete).
    │   ├── DashboardGrid.tsx      # responsive widget grid; dnd-kit widget reorder (edit + desktop only),
    │   │                          #   empty state, duplicate/resize handlers.
    │   ├── WidgetFrame.tsx        # widget card chrome: head (grip/icon/title/AI tag/kebab) + body that
    │   │                          #   resolves data via useWidgetData and renders Loading/Empty/Error/Data.
    │   ├── DashboardSkeleton.tsx  # full-page loading skeleton while the collection query resolves.
    │   ├── Modal.tsx / ModalHead.tsx  # local modal shell + standard head (icon/title/sub/close).
    │   ├── modals/
    │   │   ├── AddWidgetModal.tsx       # catalog picker: AI banner, search, category chips, Community section.
    │   │   ├── AiWidgetModal.tsx        # AI Widget Studio: prompt + viz picker + generated live preview.
    │   │   ├── DashboardFormModal.tsx   # create/edit dashboard (name/icon/starter template).
    │   │   ├── DashboardConfigModal.tsx # per-dashboard layout settings (columns/density/default size).
    │   │   ├── WidgetConfigModal.tsx    # split live-preview + form (title/size/rows/period/toggles).
    │   │   ├── DeleteConfirmModal.tsx   # generic confirm + info-only "blocked" variant.
    │   │   └── IconPicker.tsx           # inline searchable PrimeIcon grid.
    │   └── widgets/
    │       ├── KpiCardWidget.tsx, RecentListWidget.tsx, ChartWidget.tsx,
    │       ├── ActivityFeedWidget.tsx, CustomWidget.tsx   # the renderers (one per kind)
    │       ├── WidgetStates.tsx         # Loading skeleton / Empty / Error states.
    │       ├── widget-registry.ts       # type → renderer + kind lookup.
    │       └── widget-shared.tsx        # Spark sparkline, tone helpers (toneStyle/toneFg).
    └── hooks/
        ├── useDashboards.ts       # collection query + create/delete/duplicate/reorder mutations.
        ├── useDashboard.ts        # single dashboard: setLayout/setConfig/rename + debounced autosave (PATCH).
        ├── useAutosave.ts         # the autosave state machine (idle/saving/saved/failed).
        └── useWidgetData.ts       # per-widget data query (POST /api/dashboards/widget-data).
```

## Locked decisions

- **State-driven modals, not `@modal` routes.** `DashboardClient` holds one `ModalState` union (exactly one
  modal — or none — open at a time). There are NO intercepting/parallel `@modal` routes for this module.
- **CSS scoped under `.dashb`.** Every selector in `dashboard.css` is nested under `.dashb`; dark mode is
  `[data-mode="dark"] .dashb …`. The page root is `<div className="dashb page">`.
- **dnd-kit reorder is edit + desktop only.** Tab reorder and widget reorder both use `@dnd-kit`; they are
  disabled on mobile and (for widgets) in view mode. Mobile forces single-column view-only mode + a banner.
- **PrimeReact components throughout** (Button/SelectButton/Dropdown/InputText/InputSwitch/Menu/Checkbox/Tag/
  Message/Skeleton). Charts render via **PrimeReact `Chart`** (Chart.js under the hood).
- **AI heuristic lives in `@ga10/shared`** (`packages/shared/src/dashboard/ai-heuristic.ts`, server+client
  safe). The client wrapper `@/lib/dashboard/ai-heuristic` tries `window.claude` first, then falls back to the
  shared heuristic.
- **Community store in `localStorage`** under key `gallium.community.v1` (`@/lib/dashboard/community-store`:
  load/share/incrementUses). Shared AI widgets are published here; not persisted server-side.

## Backend

- **DB:** `dashboard` table (Prisma `model dashboard`, `prisma/schema.prisma`). Migration applied separately
  (see Deferred).
- **Service/repository:** `src/server/services/dashboard.service.ts` + `src/server/repositories/dashboard.repository.ts`;
  Zod schemas in `src/server/http/schemas/dashboard.ts`.
- **Widget data:** `src/server/services/widget-data.service.ts` — **27 resolvers** with Casbin office-scoping
  (kept in sync 1:1 with `DASHBOARD_CATALOG` types). Original five-domain set: `kpi.beneficiaries`,
  `kpi.documents`, `kpi.library`, `kpi.notifications`, `kpi.formCompletion`, `list.recentDocuments`,
  `list.recentBeneficiaries`, `list.topViewed`, `list.topDownloaded`, `list.formAssignments`,
  `chart.beneficiariesByOffice`, `chart.beneficiariesByStatus`, `chart.beneficiaryTrend`, `feed.activity`.
  Casper additions (cases / outcomes / enrollment / pathway / risk): `kpi.casesActive`,
  `kpi.enrollmentsActive`, `kpi.formsPendingValidation`, `kpi.avgOutcomeImprovement`, `chart.casesByOffice`,
  `chart.casesByStatus`, `chart.enrollmentsByService`, `chart.engagementsByPathway`, `chart.riskDistribution`,
  `chart.riskTrend`, `chart.newIntakesTrend`, `chart.formsFinalizedTrend`, `chart.outcomeChangeByIndicator`.
- **API:** under `app/api/dashboards/*` — `route.ts` (list/create), `[id]/route.ts` (get/patch/delete),
  `[id]/duplicate/route.ts`, `reorder/route.ts`, `widget-data/route.ts` (POST), `ai-widget/route.ts`.

### Office-scoping CAVEATS (read before changing a resolver)

- `feed.activity` is **userId-scoped for non-admins** — `unified_application_log` has no `officeId`, so a
  non-admin only sees their own activity (admins see all).
- `kpi.formCompletion` / `list.formAssignments` scope via the **beneficiary join** (the assignment's
  beneficiary's office), since assignments carry no office directly.
- `kpi.notifications` is **user-scoped** (your own unread count), not office-scoped.

## i18n

- Namespace **`dashboardPages.builder.*`** — every component calls `useTranslations('dashboardPages.builder')`.
- Add new keys to `apps/web/messages/en.json` (authoritative) **and** `es.json` (real Spanish — es is the
  primary/default locale), then run `pnpm i18n:sync` (from `apps/web`) to propagate `[TODO]`-prefixed English
  stubs to `de/fr/it/pt/ar`. Preserve ICU placeholders (`{value}`, `{author}`, `{uses}`, `{max}`, `{name}`,
  `{target}`).
- Top-level key groups: `title`/`subtitle`/`mobileBanner`, `breadcrumbs`, `mode`, `settings`, `autosave`,
  `common`, `tabs`, `states`, `grid`, `frame`, `menu`, `toast`, `kpi`, `addWidget` (incl. dynamic
  `categories.{all,kpis,lists,charts,activity,community}`), `config`, `widgetConfig`, `form` (incl. dynamic
  `templates.{blank,summary,operations}.{name,desc}`), `iconPicker`, `delete`, `deleteWidget`,
  `deleteDashboard`, `ai`, `toasts`.

## Data shapes & constants (`@ga10/shared`)

- `packages/shared/src/constants/dashboard-catalog.ts` owns the shared data:
  - **`spanFor(size, cols)`** — column-span mapping (`S→1, M→2, L→3, FULL→cols`, clamped to `cols`).
  - **`DASHBOARD_CATALOG`** (27 entries) + `CATALOG_BY_TYPE`; default sizes per widget (`defaultSize`).
  - **`DASHBOARD_CATEGORIES`** picker buckets; **`WIDGET_TONES`** palette.
  - **`STARTER_TEMPLATES`** (blank/summary/operations) for the create flow.
  - **`DEFAULT_DASHBOARD_LAYOUT`** + name `"Overview"` / icon `pi-home` — the auto-provisioned default.
- Density values: `comfortable` | `compact`. Columns: 1–4. Sizes: `S | M | L | FULL`.

## Deferred / known

- **P2 config reserved:** `filters` and `refreshIntervalSec` exist (optional) in the `DashboardConfig` type but
  are not wired into the UI yet (P2-reserved, unused in P1).
- **Toast position:** uses the app default (bottom-right on this branch). The top-right toast skin is a separate
  refactor branch and is NOT assumed here.
- **Migration:** the `dashboard` table migration is applied separately at the DB layer (not part of the i18n/docs
  change).
- **Non-default dashboard inline rename/edit** is effectively only reachable on the active tab (renaming a
  non-active tab is a no-op until per-id patching lands).
- **i18n stubs:** `de/fr/it/pt/ar` carry `[TODO]`-prefixed English for `dashboardPages.builder.*` — refine to
  real translations later; only `en`/`es` are authored.
