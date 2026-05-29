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
- `prisma/` — Schema, migrations, seed.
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
