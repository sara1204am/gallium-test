# AGENTS.md — apps/web

Next.js 15 App Router app. Full-stack: SSR + Route Handlers + Prisma + AI.

## Layout

- `src/app/` — App Router (pages, layouts, route handlers).
- `src/app/api/` — REST endpoints (Route Handlers).
- `src/components/` — Cross-feature components (forms, table, browser, viewer, dms, layout).
- `src/hooks/` — Custom React hooks.
- `src/lib/` — Client-side libraries (data, db, sync, i18n, stores, ai client hooks).
- `src/server/` — SERVER-ONLY code (services, repositories, auth, mailer, storage, ai server, redis, prisma).
- `src/styles/` — Global CSS, Tailwind base.
- `prisma/` — Schema, migrations, seed. `prisma/seed-users-roles.ts` is a focused seed that only populates users / roles / role_mapping / user_office (5 singleton users — one per boundary-case role: `super_admin`, `admin`, `editor`, `viewer`, `beneficiary` — all sharing the password `sample`). Run with `pnpm --filter @ga10/web db:seed:users-roles`. Full list of seeded emails and conventions: `prisma/seed-users-roles.README.md`.
- `messages/` — next-intl JSON.
- `e2e/` — Playwright tests.

## Boundary rule

- `src/lib/**` may import from `src/components/**`, `src/hooks/**`, `@ga10/shared`. NEVER from `src/server/**`.
- `src/server/**` may import from `@ga10/shared` and `src/server/**`. NEVER from `src/lib/**` or `src/components/**`.
- `src/app/**` is the meeting point. Server Components import from `src/server/**`. Client Components (`'use client'`) import from `src/lib/**`.

## Commands

- `pnpm dev` — Next.js dev server on :3000.
- `pnpm build` — Production build.
- `pnpm prisma:migrate` — Apply migrations.
- `pnpm db:seed` — Seed local DB.
- `pnpm db:seed:users-roles` — Seed only the user/role/role_mapping/user_office rows (5 singleton role users + their roles). See `apps/web/prisma/seed-users-roles.README.md`.
- `pnpm test` — Vitest.
- `pnpm test:e2e` — Playwright.

## Read first when editing

- This file
- The `AGENTS.md` of the directory you're editing (if it exists)
- Matching `.claude/rules/*.md`
- Matching `.claude/skills/*/SKILL.md`

## Admin modules

- `/admin/translations` — Translation Manager. Draft/publish workflow, AI-assisted authoring, version history, glossary, shared groups, post-publish sync to `messages/*.json`. See `src/app/(dashboard)/admin/translations/AGENTS.md`. New BullMQ queue: `translation-ai`.
- `/admin/bug-reports` — User-submitted bug reports with admin triage.
- `/admin/i18n` — **Deprecated** flat-table editor. Superseded by `/admin/translations`. Underlying `translation` table has been renamed to `form_engine_translation` and is reserved for form-engine runtime chrome.

## Status

Phase 0 — scaffolded. Phase 1 work begins with auth + user + office + catalog + beneficiary.
