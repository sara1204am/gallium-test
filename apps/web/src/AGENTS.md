# AGENTS.md — apps/web/src

Source-tree root for the Next.js app. See parent `apps/web/AGENTS.md` for build
commands and workspace import rules.

## Directory map

- `app/` — Next.js App Router: pages, layouts, Route Handlers, Server Actions. See `app/AGENTS.md`.
- `components/` — Cross-feature React components. See `components/AGENTS.md`.
- `hooks/` — Cross-cutting React hooks. See `hooks/AGENTS.md`.
- `lib/` — Client-side libraries: API clients, Dexie/offline, sync, formatters. See `lib/AGENTS.md`.
- `context/` — React context providers. See `context/AGENTS.md`.
- `i18n/` — next-intl request configuration. See `i18n/AGENTS.md`.
- `store/` — Zustand client stores (connectivity, dirty-state, event buffer, etc.).
- `styles/` — Global CSS / theme + modal/toast skins.
- `workers/` — Browser Web Workers (OPFS, sync, upload). See `workers/AGENTS.md`.
- `server/` — Server-only code. See `server/AGENTS.md`.
- `middleware.ts` — Next.js edge middleware (auth/audience routing). `sw.ts` — Serwist PWA service worker source.

## The one hard boundary

`server/` is server-only. `components/`, `hooks/`, `lib/`, `context/` are client-or-shared.
A `'use client'` file must never import from `server/`, and `server/` must never import a
client module. Cross the boundary only through Route Handlers (`app/api/*`) or Server Actions.

## Read first

- `.claude/rules/react-patterns.md`, `.claude/rules/server-layer.md`, `.claude/rules/i18n.md`
- The local `AGENTS.md` of whichever subdirectory you are editing.
