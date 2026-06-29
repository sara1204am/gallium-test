# CommandPalette — ⌘K command palette data

This directory holds **only** the client-safe navigation dataset for the palette. The
palette component itself lives one level up at `../CommandPalette.tsx` (mounted once by
`components/Providers.tsx`; opens on ⌘K / Ctrl-K or the `commandpalette:open` CustomEvent
dispatched from the AppShell topbar).

The searchable destinations now have a **single source of truth** at
`src/lib/nav.ts` (client-safe). `navigation-items.ts` is a backward-compatible
re-export: `NAV_ITEMS as NAVIGATION_ITEMS` / `NavItem as NavigationItem`
(`{ id, name, description, keywords, href, icon? }`). `CommandPalette.tsx`
imports it and ranks entries by keyword match. Prefer importing from `@/lib/nav`
directly.

The server-side AI navigation tool (`src/server/ai/tools/navigation.tools.ts`)
re-exports the same `@/lib/nav` list (as `NAVIGATION_TOOLS`/`NavigationTool`), so
there is **no longer a duplicated list to keep in sync** — add new routes in
`@/lib/nav` only.

## Critical files

- `navigation-items.ts` — thin re-export of `NAVIGATION_ITEMS`/`NavigationItem`
  from `@/lib/nav` (the real list lives there).
