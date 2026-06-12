# AppShell — authenticated dashboard shell

The keystone layout for every authenticated page. `index.tsx` exports
`AppShell({ children })`, mounted once by `app/(dashboard)/layout.tsx` wrapping all
dashboard routes. All strings use i18n namespace `navigation`.

Navigation uses a **Rail + Panel** pattern: a permanent 64px icon rail of
*categories* plus a 208px panel showing the active category's items.

## Files

- `index.tsx` — the exported `AppShell`: the `['me']` user query, the blocking
  consent/first-login **gate**, the WS force-logout handler, sign-out, the slim
  **topbar** (panel/drawer toggle, command-palette ⌘K trigger, `OfflineBadge`,
  `LanguageSelector`), banners, `<main>`, and the global floating mounts
  (`SessionExpiredModal`, `PageTrackingMount`, `ConsoleCaptureMount`,
  `BugReporterMount`, `AssistantWidget`). Owns `panelOpen` (persisted
  `ga10-rail-panel-open`) + mobile `sidebarOpen`; the hamburger toggles the panel
  on desktop and the drawer on mobile.
- `nav-config.ts` — **source of truth** for navigation: `NAV_CATEGORIES`
  (home / operations / tools / administration), the `NavLink`/`NavSubLink`/
  `NavCategory` types, plus helpers `isActive`, `allNavLinks`, `categoryForPath`.
  Update this when adding a top-level route. `superadminOnly` items are filtered
  in `RailSidebar`.
- `RailSidebar.tsx` — orchestrator. Holds favorites (localStorage
  `ga10-rail-favorites`), active category (sessionStorage `ga10-rail-category`),
  submenu open-state, and the theme/profile popovers. Builds the synthetic
  **Pinned** category from favorites, role-filters items, fetches branding
  (`useSystemBranding` → `/api/system/branding`), and renders `Rail` + `Panel` +
  the two popovers. Receives `panelOpen` from `AppShell`.
- `Rail.tsx` — the 64px rail: branded logo, category buttons (active right-bar +
  active-route dot), bottom cluster (`AssistantFabToggle`, `NotificationBell`,
  theme swatch), avatar. Exports `BrandingData`.
- `Panel.tsx` — the 208px panel: header (category label + collapse), scrollable
  `NavRow` list, footer (avatar + name + role → profile menu).
- `NavRow.tsx` / `SubItem.tsx` — panel rows; leaf rows show a hover-to-pin star,
  rows with `children` show an expand chevron + indented `SubItem`s.
- `RailThemePanel.tsx` — theme-swatch popover. Reuses the theme engine
  (`@/lib/theme` `applyTheme`/`THEMES`/`readStoredTheme`) and replicates
  `ThemeSelector`'s apply→persist(`setPreference`)→rollback flow.
- `ProfileMenu.tsx` — avatar popover (user card → Settings → Sign out).

## Styling

Rail/panel chrome uses the `--rail-*` tokens in `src/styles/gallium.css`
(saturated brand color + always-white text, one block per `data-theme` ×
`data-mode` from the design handoff) — independent of the `--color-primary`
inversion the rest of the UI uses in dark mode. `.rail-cats` / `.rail-action`
helpers there hide the rail scrollbar and normalize the reused topbar controls.

## Behavior

- User comes from the shared `useQuery(['me'], me)` (`@/lib/api/auth`). Roles gate
  the superadmin-only `/admin/system-settings` item via `isSuperAdmin`
  (`@ga10/shared`).
- **Blocking gate:** if `user.staffConsentPending` → `/consent`, else if no
  `firstLoginCompletedAt` → `/welcome`. The gate renders full-screen with no
  chrome and none of the floating mounts.
- Installs the WS force-logout handler via `installForceLogoutHandler`. Sign-out
  calls `logout()` then redirects to `/login`.
