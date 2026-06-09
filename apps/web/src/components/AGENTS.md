# AGENTS.md — apps/web/src/components

Cross-feature React components. A component used by only one route is co-located in
that route directory instead (per `.claude/rules/react-patterns.md`).

## Layout

- Feature component groups: `address-book/`, `alerts/`, `beneficiaries/`, `bug-reporter/`,
  `catalog/`, `catalogs/`, `consent/`, `dms/`, `library/`, `offices/`, `users/`,
  `RecentItems/`, `NotificationBell/`, `LanguageSelector/`, `Ga10Upload/`, `UserAvatar/`,
  `ForbiddenView/`.
- `AppShell/` — the authenticated dashboard shell (sidebar, topbar).
- `DataBrowser/` — the generic list browser (table / card / kanban views, filters,
  saved views, virtual rows). Reused by every list screen.
- Shared primitives at top level: `EmptyState`, `PageSkeleton`, `TableSkeleton`,
  `DeleteConfirmDialog`, `Providers`, `QueryProvider`, `ThemeSelector`,
  `AIGate`, `CommandPalette`, and others.
- Sub-modules with their **own `AGENTS.md`** — read it before editing them:
  `modal/`, `report-designer/`, `forms/` (the Ga10Forms runtime renderer + the
  `pdf/` export components), `form-engine/` (the authoring workbench).

## Conventions

- Functional components only. One component per file; named export; file name = component name.
- Server Component by default — add `'use client'` ONLY for state, refs, effects, browser
  APIs, or event handlers.
- Never import from `src/server/*`.
- All user-visible text via `useTranslations()` (next-intl). No hardcoded strings.
- Client data fetching via TanStack Query; forms via React Hook Form + Zod.
- Lists need a stable `key` — never the array index for a reorderable list.
- Memoize expensive children with `React.memo`; `useCallback` only for memoized children.
- **Modals** must use the canonical `AppDialog` from `@/components/ui/AppDialog`.
  Do not import `Dialog` directly from `primereact/dialog`.
  `AppDialog` defaults to draggable + resizable; non-dismissible dialogs
  (`closable={false}`) are automatically non-draggable and non-resizable.
  The AI Assistant modal skin lives in `apps/web/src/styles/modal-skin.css`.
- **Toast notifications** must use the `useToast()` hook from
  `@/context/ToastContext`. Do not mount a local `<Toast ref={...} />` or
  import `Toast` directly from `primereact/toast`. The global toast container
  is mounted once in `Providers.tsx` (position `top-right`, AI Assistant skin
  via `apps/web/src/styles/toast-skin.css`). Lives contract: success/info
  3500 ms, warn 5000 ms, error 6000 ms.
- The only sanctioned exceptions: `components/consent/{ui.tsx,AiDialog.tsx}`
  (bespoke `Dialog` wrapper, not PrimeReact) and `form-engine/editor/ProfilesTab.tsx`
  (inline `div[role="dialog"]` inside a drawer, not a true modal).

## Read first

- `.claude/rules/react-patterns.md`
- `.claude/rules/i18n.md`
- `.claude/rules/forms-engine.md` (when touching forms)
