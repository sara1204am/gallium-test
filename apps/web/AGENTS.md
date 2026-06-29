# AGENTS.md — apps/web

Next.js 16 App Router app (Turbopack). Full-stack: SSR + Route Handlers + Prisma + AI.

## Layout

- `src/app/` — App Router (pages, layouts, route handlers).
- `src/app/api/` — REST endpoints (Route Handlers).
- `src/components/` — Cross-feature components (forms, table, browser, viewer, dms, layout).
- `src/hooks/` — Custom React hooks.
- `src/lib/` — Client-side libraries (data, db, sync, i18n, ai client hooks).
- `src/store/` — Zustand client stores. `src/context/` — React context providers. `src/i18n/` — next-intl request config. `src/workers/` — browser Web Workers (OPFS, sync, upload).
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

- `pnpm dev` — Next.js dev server on :3650.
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
- `/admin/i18n` — **Removed.** The old flat-table editor is gone; `/admin/translations` is the only translation surface. The underlying `translation` table was renamed to `form_engine_translation` and is reserved for form-engine runtime chrome.
- `/admin/import` — **Unified Import v2**. Single wizard for all bulk CSV/XLSX imports (admin + address-book flows merged). Supports multi-level (parent + 1 child) and three AI features. See `src/app/(dashboard)/admin/import/AGENTS.md`. New BullMQ queues: `data-import-validate` (concurrency 1, dry-run) + `data-import-execute` (concurrency 2, real).

## Casbin resource keys (Import v2)

The unified import surface uses `data_import:<entityType>` as the Casbin resource key, where `<entityType>` matches the Prisma model name (e.g. `data_import:beneficiary`, `data_import:address_book`, `data_import:user`, `data_import:office`, `data_import:catalog_item`). Enforce at the entry point of every unified endpoint — do not split check + mutate, always check first.

## PII in AI calls (Import v2)

The three import AI features (header normalization, quality report, error explanation) send sample rows and failing-row payloads to the LLM. Respect the per-batch `optOutPii` flag in `DataImportAiSettings` at the prompt-construction layer (`apps/web/src/server/services/data-import-ai-*.service.ts`): when `optOutPii=true`, prompts must use field names and aggregated patterns only — never actual row data. Treat LLM traffic as a data-exfiltration surface.

## Status

Production. Core domains (auth, users, offices, catalogs, beneficiaries, DMS,
library, reports, forms engine, portal) plus the Casper-migration domains
(centers, activities, pathways, indicators, measurement-scales, services) are
all built and shipping. See `docs/INDEX.md` for the current module map.
