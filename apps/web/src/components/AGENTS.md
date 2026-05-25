# AGENTS.md — apps/web/src/components

Cross-feature React components. A component used by only one route is co-located in
that route directory instead (per `.claude/rules/react-patterns.md`).

## Layout

- Feature component groups: `address-book/`, `alerts/`, `beneficiaries/`, `catalog/`,
  `catalogs/`, `consent/`, `dms/`, `library/`, `offices/`, `users/`, `RecentItems/`,
  `SupportBot/`, `support/`, `NotificationBell/`, `LanguageSelector/`, `Ga10Upload/`,
  `UserAvatar/`, `ForbiddenView/`.
- `AppShell/` — the authenticated dashboard shell (sidebar, topbar).
- `DataBrowser/` — the generic list browser (table / card / kanban views, filters,
  saved views, virtual rows). Reused by every list screen.
- Shared primitives at top level: `EmptyState`, `PageSkeleton`, `TableSkeleton`,
  `DeleteConfirmDialog`, `Providers`, `QueryProvider`, `ThemeSelector`,
  `AIGate`, `CommandPalette`, and others.
- Sub-modules with their **own `AGENTS.md`** — read it before editing them:
  `modal/`, `report-designer/`.
  <!-- TODO(form-redesign): `form-engine/` + `forms/` component trees (and `FormRenderer`)
       were removed in the Phase 0 teardown of the Form Engine; rebuilt in Phase 7. -->

## Conventions

- Functional components only. One component per file; named export; file name = component name.
- Server Component by default — add `'use client'` ONLY for state, refs, effects, browser
  APIs, or event handlers.
- Never import from `src/server/*`.
- All user-visible text via `useTranslations()` (next-intl). No hardcoded strings.
- Client data fetching via TanStack Query; forms via React Hook Form + Zod.
- Lists need a stable `key` — never the array index for a reorderable list.
- Memoize expensive children with `React.memo`; `useCallback` only for memoized children.

## Read first

- `.claude/rules/react-patterns.md`
- `.claude/rules/i18n.md`
- `.claude/rules/forms-engine.md` (when touching forms)
