# AGENTS.md — apps/web/src/components

Cross-feature React components. A component used by only one route is co-located in
that route directory instead (per `.claude/rules/react-patterns.md`).

## Layout

- **Every subdirectory here now has its own `AGENTS.md` — read it before editing that
  group.** Key ones:
  - `AppShell/` — the authenticated dashboard shell (sidebar, topbar, global mounts).
  - `DataBrowser/` (+ `databrowser-ui/`) — the generic list browser (table / card / kanban,
    filters, saved views, virtual rows). Reused by every list screen.
  - `ui/` — the canonical `AppDialog` primitive (all modals wrap it).
  - `ConfirmActionDialog/` — shared, domain-agnostic modal for critical/destructive
    actions: gating (step-up reauth / offline confirm-by-name), consequences alert,
    state machine, anti double-submit, a11y. Imperative `useConfirmAction()` +
    declarative/controlled modes. Distinct from `DeleteConfirmDialog` (simple) and
    DataBrowser's bulk `ConfirmDialog` — see its `AGENTS.md` for which to use.
  - `forms/` — the Ga10Forms runtime renderer + `pdf/` export; `form-engine/` — the
    authoring workbench; `modal/` — the intercepting `@modal` route shells.
  - `ai/assistant/` — the app-wide Global AI Assistant widget (FAB, chat panel, engine seam).
  - Feature groups consumed by route pages: `address-book/`, `alerts/`, `beneficiaries/`,
    `bug-reporter/`, `catalog/`, `consent/`, `dms/`, `library/`, `notifications/`, `offices/`,
    `reports/`, `users/`, plus small widgets `NotificationBell/`, `LanguageSelector/`,
    `Ga10Upload/`, `UserAvatar/`, `RecentItems/`, `ForbiddenView/`, `tracking/`, `CommandPalette/`.
- Shared primitives at top level (no subdir): `EmptyState`, `PageSkeleton`, `TableSkeleton`,
  `DeleteConfirmDialog`, `Providers`, `QueryProvider`, `ThemeSelector`, `AIGate`,
  `CommandPalette.tsx`, `NotFoundBackButton` (the root `app/not-found.tsx` client island —
  `router.back()` with a home fallback), and others.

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
- **Flags** must render via the shared `<Flag code={code} height={n} />` from
  `@/components/Flag` (serves SVGs from `/public/flags/4x3/`; language→country map in
  `@/lib/format/language-flags.ts`). Pass the BCP-47 **language** code (`en`, `ar`…), not a
  country code. NEVER use emoji flags (the `flag` DB field emoji or a derived 2-letter code):
  flag emojis don't render on Windows — they fall back to the regional-indicator letters
  (`🇬🇧`→"GB", `🇸🇦`→"SA").
- The only sanctioned exceptions: `components/consent/{ui.tsx,AiDialog.tsx}`
  (bespoke `Dialog` wrapper, not PrimeReact) and `form-engine/editor/ProfilesTab.tsx`
  (inline `div[role="dialog"]` inside a drawer, not a true modal).

## Read first

- `.claude/rules/react-patterns.md`
- `.claude/rules/i18n.md`
- `.claude/rules/forms-engine.md` (when touching forms)
