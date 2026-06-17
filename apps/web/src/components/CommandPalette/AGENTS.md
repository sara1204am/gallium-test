# CommandPalette — ⌘K command palette data

This directory holds **only** the client-safe navigation dataset for the palette. The
palette component itself lives one level up at `../CommandPalette.tsx` (mounted once by
`components/Providers.tsx`; opens on ⌘K / Ctrl-K or the `commandpalette:open` CustomEvent
dispatched from the AppShell topbar).

`navigation-items.ts` exports `NAVIGATION_ITEMS: NavigationItem[]` (`{ id, name,
description, keywords, href }`) — the searchable destinations. `CommandPalette.tsx`
imports it and ranks entries by keyword match.

The same shape is duplicated server-side at `src/server/ai/tools/navigation.tools.ts` for
the AI navigation tool; this client copy exists so the `'use client'` palette never imports
across the server/client boundary. Keep the two lists in sync when adding routes.

## Critical files

- `navigation-items.ts` — `NavigationItem` interface + `NAVIGATION_ITEMS` array.
