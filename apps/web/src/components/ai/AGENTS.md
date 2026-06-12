# ai — AI-powered UI components (parent namespace)

Home for cross-feature, AI-facing React components. This is a namespace directory: the
backend AI surface lives under `apps/web/src/app/api/ai/*` (e.g. `/api/ai/agent`,
`/api/ai/capabilities`, `/api/ai/settings`, plus per-feature routes like `/api/ai/suggest`,
`/api/ai/translate`, and the `/api/ai/databrowser/*` family). Components here are the
client-side consumers of that surface.

## Contents

- **`assistant/`** — the Global AI Assistant: a floating, role-aware chat widget mounted
  app-wide (FAB launcher + slide-in panel + settings modal). It is the only component group
  under `ai/` today and has its **own AGENTS.md** — read `assistant/AGENTS.md` for its
  architecture, engine seam, HITL rules, and `/api/ai/agent` + `/api/ai/capabilities` +
  `/api/ai/settings` wiring. Do not re-document it here.

Note: most other AI features (DataBrowser AI, catalog/office/translate helpers) consume the
`/api/ai/*` routes from *co-located* components inside their own route directories, not from
this folder. Add a component here only when it is genuinely cross-feature and AI-specific.

## Adding a sibling to `assistant/`

1. Create a new subdirectory under `ai/` (one feature group per folder), `'use client'` only
   where state/refs/browser APIs are needed.
2. Route all user-visible strings through `useTranslations()` (next-intl) — no hardcoded text.
3. Call the relevant `/api/ai/*` endpoint via the client API layer / TanStack Query; never
   import `src/server/*` from a client component.
4. Give the new subdirectory its own AGENTS.md if it grows beyond a couple of files.

## Critical files

- `assistant/` — Global AI Assistant widget (see its own AGENTS.md).

## Read first

- `assistant/AGENTS.md` — the only documented module under this namespace.
- The parent `apps/web/src/components/AGENTS.md` (AppDialog + ToastContext conventions).
- `.claude/rules/react-patterns.md`, `.claude/rules/i18n.md`.
