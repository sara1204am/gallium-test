# AppShell — authenticated dashboard shell

The keystone layout for every authenticated page. Single file `index.tsx` exports
`AppShell({ children })`, mounted once by `app/(dashboard)/layout.tsx` wrapping all
dashboard routes. All strings use i18n namespace `navigation`.

## What it renders

- **Sidebar** (`Sidebar` + `SidebarNav`, both local to this file) — fixed left nav driven
  by the in-file `NAV: NavEntry[]` array (links / section headers / dividers). Collapsible
  on desktop (persists `ga10-sidebar-collapsed` in localStorage), drawer on mobile. Brand
  header picks logo via `useSystemBranding` (fetches `/api/system/branding`) → `logoH` >
  `logoV` > `PresetLogoMark` > letterform. Footer shows `UserAvatar` + sign-out.
- **Topbar** (`<header>`) — hamburger toggle, command-palette trigger (dispatches the
  `commandpalette:open` CustomEvent; ⌘K hint), `OfflineBadge`, `NotificationBell`,
  `ThemeSelector`, `LanguageSelector`, `AssistantFabToggle`, settings link.
- **Banners + content** — `ConnectivityBanner`, `WsStatusBanner`, then `{children}` in
  `<main>`.
- **Global floating mounts** rendered by the shell (not via children, so the gate branch
  can suppress them): `SessionExpiredModal`, `PageTrackingMount`, `ConsoleCaptureMount`,
  `BugReporterMount`, `AssistantWidget`.

## Behavior

- User comes from the shared `useQuery(['me'], me)` (`@/lib/api/auth`). Roles gate the
  superadmin-only `/admin/system-settings` link via `isSuperAdmin` (`@ga10/shared`).
- **Blocking gate:** if `user.staffConsentPending` → `/consent`, else if no
  `firstLoginCompletedAt` → `/welcome`. Any other route redirects to the gate; the gate
  renders full-screen with no chrome and none of the floating mounts.
- Installs the WS force-logout handler via `installForceLogoutHandler`
  (`@/lib/sync/force-logout`). Sign-out calls `logout()` then redirects to `/login`.

## Critical files

- `index.tsx` — the entire shell (helpers `useSystemBranding`, `isActive`, `SidebarNav`,
  `Sidebar`, and the exported `AppShell`). The `NAV` array is the source of truth for the
  sidebar; update it when adding a top-level route.
