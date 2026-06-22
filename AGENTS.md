# Gallium — Next.js Full-Stack Platform

A single Next.js 16 full-stack application plus a separate Node worker process. Offline-first PWA, AI-first UX, beneficiary-centric domain.

## Topology

- `apps/web` — Next.js 16 App Router (UI + Route Handlers + Server Actions, Turbopack). Owns Prisma.
- `apps/worker` — Node 22 process. WebSocket (raw `ws`), scheduler (toad-scheduler), background jobs (BullMQ): OCR, Whisper, parse-document, anonymize.
- `packages/shared` — Cross-app types, Zod schemas, constants.
- `nginx/` — Reverse proxy config.

## Tech Stack

- Next.js 16 (Turbopack) + React 19.2 + TypeScript 5.7 strict
- Prisma 6 + PostgreSQL 16
- Redis 7 (BullMQ + rate limit + casbin policy reload)
- MinIO / S3 (DMS storage)
- PrimeReact + Tailwind v4
- React Hook Form + Zod, TanStack Query v5, Zustand v5
- Dexie 4 (offline) + OPFS (offline files)
- next-intl + DB-driven translations
- @serwist/next (PWA)
- raw `ws` (server in worker, client in web)
- Vitest + RTL + Playwright

## Commands

```bash
pnpm install                # workspace install
pnpm -w dev                 # web + worker concurrently
pnpm --filter @ga10/web dev
pnpm --filter @ga10/worker dev
pnpm -w typecheck
pnpm -w lint
pnpm -w test
docker compose up -d        # postgres + redis + minio
pnpm setup                # bootstrap interactivo del entorno (Windows/Linux/macOS)
pnpm setup --check        # solo pre-flight: verifica requisitos sin modificar nada
pnpm version:current        # print the current platform version (root version.txt)
pnpm release:patch          # bump patch locally (also: release:minor / release:major)
```

Versioning: the platform version lives in root `version.txt` (source of truth,
mirrored to `package.json#version`). **Patch is auto-bumped on every merge to
`master`** by `deploy.yml`; for minor/major run `pnpm release:{minor|major}`.
Never edit `version.txt` by hand — see `.claude/rules/versioning.md`.

## Safety rules

Regardless of context:

- No force-push to `main` or any release branch.
- No `prisma migrate reset` without explicit confirmation in the same turn.
- No `git reset --hard` outside a feature branch.
- Never commit `.env` files.
- Never edit `version.txt` / `package.json#version` by hand — the patch is
  auto-bumped in CI on merge to `master`; use `pnpm release:{minor|major}` for
  larger bumps. See `.claude/rules/versioning.md`.

## AI operational layer

- `AGENTS.md` per important directory — what is here + local rules.
- `.claude/rules/*.md` — globbed rules (auto-applied to matching files).
- `.claude/skills/*/SKILL.md` — repeatable workflows. **Project workflow skills:**
  - `add-ai-capability` — add an AI-powered capability (suggest, validate, chat, agent task).
  - `add-api-endpoint` — add a single REST API endpoint (Route Handler).
  - `add-background-job` — add a background job (BullMQ producer + worker consumer).
  - `add-prisma-migration` — add a Prisma migration safely (schema change, rename, drop).
  - `add-translation-key` — add a translation key (or set) and propagate to all languages.
  - `add-websocket-event` — add a typed WebSocket event (server emit + client consume) over raw `ws`.
  - `convert-form-to-modal` — convert a standalone add/edit form page into the Modal Forms pattern (`@modal` slot).
  - `new-agents-md` — create an `AGENTS.md` for a directory that lacks one.
  - `new-composite-module` — scaffold a parent + 1-N child module end-to-end (DB → API → pages → nav → i18n → ACL), cloning `beneficiaries`.
  - `new-field-type` — add a new field type to the Ga10Forms engine.
  - `new-module` — add a new feature module (entity domain) end-to-end across the stack.
  - `new-module-agents-md` — create the per-module `AGENTS.md` right after `new-module` scaffolds it.
  - `new-page` — add a new page (route) to the Next.js App Router.
  - `rebrand-platform` — re-brand the platform (colors, logo, favicon, name, theme presets).
  - `ai-styling-assistant` — change colors, branding, the staff theme, the login screen, or the beneficiary portal look.

- **Custom workflow skills (added 2026-06):**
  - `add-pdf-template` — new server-rendered PDF template in `apps/worker` (`@react-pdf/renderer` + `@signpdf` + `jsbarcode`).
  - `add-portal-page` — new page under `apps/web/src/app/(portal)/portal/` (audience `aud:"portal"`, portal UI kit, `with-portal-auth`).
  - `add-ga10forms-schema` — design or migrate a Ga10Forms engine schema (bump version, fields, validators, i18n).
  - `write-adr` — new Architecture Decision Record in `docs/adr/` (0001-…) + update `adr-index.md`.
  - `first-time-contributor` — clean-clone onboarding end-to-end (`pnpm install` → docker → migrate → seed → dev).
  - `add-ai-prompt-template` — new AI prompt template versioned in Langfuse (Anthropic/OpenAI) with JSON-mode contract.
  - `add-ocr-job` — OCR job (Tesseract.js + clamdjs AV + S3).
  - `add-whisper-job` — Whisper transcription job (OpenAI API).
  - `add-pdf-parse-job` — PDF/docx/xlsx parse job (pdf-parse + mammoth + exceljs).
  - `add-anonymize-job` — PII redaction job (GDPR; libphonenumber-js + DOMPurify + audit report).
  - `debug-offline-sync` — diagnose Dexie + OPFS + serwist sync state of a user.
  - `add-casper-import` — import the Casper ETL dump (`apps/web/prisma/casper-etl/gallium-data-full.sql.gz`) into the dev DB.
  - `docker-dev-reset` — full reset of the local dev stack (postgres + redis + minio).
  - `refactor-knip-deps` — `knip`-driven dead-dependency removal with verification.
  - `read-sentry-issue` — Sentry triage with the project stack context (Next.js 16 + worker + Prisma).
  - `document-module` — generate or refresh an `AGENTS.md` for an existing module.
  - `build-agent-task` — multi-step Anthropic agent task with Zod-typed tools.
  - `understand-module` — 1-page map of an existing module (files, entry points, public API, risks, owner).

- `.agents/skills/*/SKILL.md` — **curated registry skills** for the active stack (see `skills-lock.json` for the full catalog). Highlights added 2026-06:
  - `tanstack-query`, `zustand`, `bullmq`, `redis`, `casbin`, `next-intl`, `dexie-offline`, `serwist-pwa` (ALTA).
  - `websockets-ws`, `docker-compose`, `authjs-jose` (MEDIA).
  - `d3-charts`, `leaflet-maps`, `web-push`, `pdf-signing`, `langfuse`, `webauthn` (BAJA).
  - Removed as obsolete: `prisma-database-setup`, `prisma-postgres`.
- `_templates/*` — code skeletons with `{{placeholders}}`.
- `orchestration-config.md` + `scripts/orchestration/` — module-to-subagent map (model tier per module). Regenerate with `pnpm orchestration:generate` after adding a module; the scanner classifies new code via heuristics and respects `orchestration:` frontmatter overrides in any `AGENTS.md`.

When you change directory structure, update the relevant `AGENTS.md` in the same change.

## Project intelligence

Long-form context that the AI operational layer above does NOT capture (the *why* of the product and the architecture):

- `docs/INDEX.md` — entry point for humans and agents.
- `docs/project-intelligence/business-domain.md` — bounded contexts, entities, glossary.
- `docs/project-intelligence/technical-domain.md` — stack rationale and non-obvious decisions.
- `docs/project-intelligence/decisions-log.md` + `docs/project-intelligence/adr-index.md` — chronological architecture decisions (ADR-style).
- `docs/project-intelligence/navigation.md` — directory map and per-task shortcuts.
- `docs/project-intelligence/business-tech-bridge.md` — domain-to-tech mapping table.

Read these when starting fresh on a non-trivial change. Update them in the same PR that motivates the change (see `docs/README_FOR_HUMANS.md`).

## Beneficiary Portal v2

Branch: `feat/beneficiary-portal-v2`. Route group: `apps/web/src/app/(portal)/`. All portal pages live under the `/portal` path prefix.

Auth: username/password with httpOnly JWT cookies (`aud: "portal"`). The portal token audience is strictly separate from the staff token audience — cross-token access is blocked at the JWT layer. `beneficiaryId` is always sourced from the verified JWT, never from request input.

Key locations:
- Pages: `apps/web/src/app/(portal)/portal/`
- Components + UI kit: `apps/web/src/components/portal/`
- API routes: `apps/web/src/app/api/portal/`
- Services: `apps/web/src/server/services/portal-*.service.ts`
- Auth middleware: `apps/web/src/server/http/with-portal-auth.ts`

Architecture decisions: `docs/adr/0042-beneficiary-portal-v2.md`.

## CI/CD

Deploy triggers on push to `master`. GitHub Actions builds Next.js in the CI runner (with `NEXT_PUBLIC_*` secrets baked in at build time), packages a tarball, SCPs it to `185.182.186.120`, and deploys via `docker cp` + PM2 inside `ga10-runtime-1`.

**Auto version bump:** `deploy.yml` patch-bumps `version.txt` (+ `package.json`) on every push to `master` — written before the build (so `/api/version` bakes it) and committed+pushed after a successful build with `[skip ci]` (loop guard). The `concurrency` block (`cancel-in-progress`) cancels any older in-progress run so two bump pushes can't collide. Details + how to extend: `.claude/skills/versioning-platform/SKILL.md` and `.claude/rules/versioning.md`.

**Full reference:** `docs/project-intelligence/ci-cd.md` — covers pipeline steps, GitHub secrets table, `NEXT_PUBLIC_*` build-time gotcha, bind-mount inode rules, NPM WebSocket config, PM2 env sourcing, worker tsx loader, and manual deploy instructions.
