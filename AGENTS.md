# Gallium — Next.js Full-Stack Platform

A single Next.js 15 full-stack application plus a separate Node worker process. Offline-first PWA, AI-first UX, beneficiary-centric domain.

## Topology

- `apps/web` — Next.js 15 App Router (UI + Route Handlers + Server Actions). Owns Prisma.
- `apps/worker` — Node 22 process. WebSocket (raw `ws`), scheduler (toad-scheduler), background jobs (BullMQ): OCR, Whisper, parse-document, anonymize.
- `packages/shared` — Cross-app types, Zod schemas, constants.
- `nginx/` — Reverse proxy config.

## Tech Stack

- Next.js 15 + React 19 + TypeScript 5.7 strict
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
```

## Safety rules

Regardless of context:

- No force-push to `main` or any release branch.
- No `prisma migrate reset` without explicit confirmation in the same turn.
- No `git reset --hard` outside a feature branch.
- Never commit `.env` files.

## AI operational layer

- `AGENTS.md` per important directory — what is here + local rules.
- `.claude/rules/*.md` — globbed rules (auto-applied to matching files).
- `.claude/skills/*/SKILL.md` — repeatable workflows (e.g. `add-api-endpoint`).
- `_templates/*` — code skeletons with `{{placeholders}}`.
- `orchestration-config.md` + `scripts/orchestration/` — module-to-subagent map (model tier per module). Regenerate with `pnpm orchestration:generate` after adding a module; the scanner classifies new code via heuristics and respects `orchestration:` frontmatter overrides in any `AGENTS.md`.

When you change directory structure, update the relevant `AGENTS.md` in the same change.
