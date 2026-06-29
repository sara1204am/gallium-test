# AGENTS.md — apps/web/src/app

Next.js 16 App Router: pages, layouts, Route Handlers, Server Actions.

## Layout

Route groups:

- `(dashboard)/` — authenticated staff app (sidebar shell). Most feature modules live
  here; many have their own per-module `AGENTS.md` — read it before editing.
- `(portal)/` — beneficiary / person-account portal (a separate auth surface).
- `auth/`, `login/`, `signup/`, `forgot-password/`, `reset-password/`, `invitation/`,
  `accept-invite/`, `verify/` — unauthenticated auth flows (`_auth/` holds the
  shared staff-auth wrappers — see its `AGENTS.md`).
- `f/` — public token-gated form access.
- `public-reports/[slug]/` — public token-gated report viewing.
- `serwist/[path]/` — Serwist PWA service-worker asset route.
- `api/` — Route Handlers (REST).
- `layout.tsx`, `global-error.tsx`, `not-found.tsx`, `globals.css` — app shell + globals.

## Conventions

- Server Components by default; `'use client'` only when the component needs interactivity.
- Route Handlers: wrap with `withAuth` / `withPortalAuth` (unless intentionally public);
  validate input with Zod; call the **service layer**, never Prisma directly.
- RSC data fetching: call the service directly — never `fetch('/api/...')` from an RSC
  (it would bypass the auth context).
- Per segment, use `loading.tsx` / `error.tsx`; `<Suspense>` for streaming UI.
- Add/edit forms follow the Modal Forms pattern (`@modal` slot — see `components/modal/AGENTS.md`).

## Skills

- `new-page` — new route. `add-api-endpoint` — new Route Handler. `new-module` — full
  feature module end-to-end. `convert-form-to-modal` — move a form into the modal pattern.

## Read first

- `.claude/rules/react-patterns.md`, `.claude/rules/server-layer.md`,
  `.claude/rules/auth-acl.md`, `.claude/rules/security.md`, `.claude/rules/i18n.md`
- The per-module `AGENTS.md` inside the route you are editing, if present.
