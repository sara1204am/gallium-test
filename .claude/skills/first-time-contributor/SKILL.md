---
name: first-time-contributor
description: "Use when onboarding a new developer to Gallium from a clean clone, or when the local environment is broken and needs to be rebuilt. Triggers on 'set up the project', 'get the dev environment running', 'I just cloned this', 'fresh setup', 'dev server won't start'. Specific to Gallium: pnpm 9.15 plus Node 22, docker-compose stack (postgres/redis/minio), `pnpm setup` bootstrap, demo creds in `prisma/seed.ts`."
---

# First-Time Contributor Setup

## When to Use

- New developer with a clean clone (no `.env`, no `node_modules`).
- Local environment is broken and needs rebuilding (docker volumes corrupted, `.env` lost, migrations drifted).
- Adding a second machine to develop against the same demo DB.

## Inputs

- OS (Windows / macOS / Linux) — `pnpm setup` handles each.
- Whether the user wants the demo dataset (`pnpm db:seed:casper`) or just role users.
- Whether they need the full Casper ETL snapshot (~hundreds of MB) or a minimal DB.

## Output

- Working local dev environment: web on `:3650`, worker on `:4400`, postgres on `:5433`, redis on `:6380`, minio on `:9200`.
- Logged-in admin session at `http://localhost:3650` with `admin@ga10.local` / `Admin123!Admin`.
- Optionally: a fully seeded demo DB with beneficiaries, forms, library items.

## Workflow

1. **Verify prerequisites** — `node -v` (must be `>=22`), `pnpm -v` (must be `>=9.15`), `docker --version`, `docker compose version`. If Node is wrong, use `nvm install 22` (or `fnm` / `volta`).
2. **Install deps** — `pnpm install` from the repo root. Uses pnpm workspaces; resolves `apps/web`, `apps/worker`, `packages/shared` and ~5 other packages.
3. **Bootstrap** — `pnpm setup` (interactive) or `pnpm setup --check` for a read-only pre-flight. Generates `.env`, validates docker, offers to start services, run migrations, and seed.
   - Re-run safely: `pnpm setup` is idempotent. `pnpm setup --reset-env` overwrites `.env`.
   - Non-interactive: `pnpm setup --yes --skip-docker --skip-db` to generate `.env` only, then start docker manually.
4. **Start the docker stack** — `docker compose up -d` (postgres + redis + minio + mailpit + adminer + langfuse + grafana + nginx + clamav). First pull takes a few minutes.
   - Health: `docker compose ps`. All services should be `healthy`.
5. **Database** — from the repo root:
   ```bash
   pnpm db:migrate          # apply all Prisma migrations
   pnpm db:seed             # minimal seed (admin user + roles + Casbin policies)
   pnpm db:seed-i18n        # populate translation_* tables from apps/web/messages/*.json
   pnpm db:seed:users-roles # only the 5 role users (admin/editor/viewer/...)
   ```
   For a fully populated demo DB: `pnpm db:seed:casper` (loads `prisma/casper-etl/gallium-data-full.sql.gz`).
6. **Start the apps** — `pnpm dev` (runs web + worker in parallel via turbo) OR run them separately:
   - `pnpm dev:web` → Next.js on `:3650`.
   - `pnpm --filter @ga10/worker dev` → worker + WebSocket on `:4400`.
7. **Log in** — open `http://localhost:3650`. Default admin credentials:
   - **Email**: `admin@ga10.local`
   - **Password**: `Admin123!Admin`
   - The role-user seed (`pnpm db:seed:users-roles`) also creates `superadmin@ga10.com`, `admin@ga10.com`, `editor@ga10.com`, `viewer@ga10.com`, `beneficiary@ga10.com` — all with password `sample` (see `apps/web/prisma/seed-users-roles.README.md`).
8. **Verify** — you should see:
   - `/login` renders with the Lara PrimeReact theme and brand panel.
   - `/admin/dashboard` loads (after login).
   - `/admin/queues` (worker port `:4400/admin/queues`) shows the bull-board queue list.
   - `curl http://localhost:4400/health` returns `{"status":"ok"}`.

## Troubleshooting

| Symptom | Fix |
|---|---|
| `pnpm setup` hangs on docker | Start Docker Desktop manually; rerun. |
| `EADDRINUSE :::3650` | `pnpm kill-ports` (root script) frees 3650/4400/5433/etc. |
| Prisma migration fails with `P3009` | `pnpm docker:down -v && docker compose up -d` then re-run. |
| `Cannot find module '@ga10/shared'` | `pnpm install` — workspace symlinks were lost. |
| Worker boots but no jobs process | Check `redis-cli -p 6380 ping`. If unreachable, restart redis container. |
| `bcrypt` prebuild fails on ARM Mac | `pnpm rebuild bcrypt` after install. |
| Web shows "Internal Server Error" on every page | `.env` missing `JWT_SECRET`. Run `pnpm setup` again. |
| `db:seed-i18n` skips with `bootstrapCompleted: true` | Re-run `pnpm db:seed` (idempotent); or delete the row in `translation_module_settings` to force. |
| `pnpm db:seed:casper` is slow | Normal — the gzipped SQL is ~50MB and imports ~6 tables. |
| Node version too old | `nvm install 22 && nvm use 22 && nvm alias default 22`. The repo enforces `>=22.0.0` in `package.json#engines`. |
| `pnpm db:seed` warns "operation timed out" on the first run | Increase Postgres `statement_timeout` via `docker compose down && docker compose up -d` (compose mounts a tuned config). |

## Project Conventions

- **Never edit `version.txt` or `package.json#version` by hand** — patch is auto-bumped in CI on merge to master.
- **Never commit `.env`** — it contains `JWT_SECRET`, DB passwords, MinIO creds.
- **Default dev ports** (from `scripts/bootstrap.mjs` `DEFAULT_PORTS`): web `3650`, worker `4400`, postgres `5433`, redis `6380`, minio API `9200`, minio console `9201`. If you change them, update both `.env` and `nginx/`.
- **Two apps + one shared package** — edits in `packages/shared` require no rebuild (workspace symlinks), but `pnpm typecheck` is the safety net.
- **Workspace filter syntax** — `pnpm --filter @ga10/web <cmd>`, `pnpm --filter @ga10/worker <cmd>`. Root `pnpm` runs everything via turbo.
- **Demo data is large** — `pnpm db:seed:casper` is the rich seed for screenshots/demos. Most contributors don't need it; the minimal `pnpm db:seed` is enough to exercise the UI.

## Reference

- Bootstrap script: `scripts/bootstrap.mjs` (entry point for `pnpm setup`).
- Default ports + checks: `scripts/bootstrap/`.
- Seed sources: `apps/web/prisma/seed.ts` (admin + demo), `apps/web/prisma/seed-users-roles.ts` (5 role users), `apps/web/prisma/casper-etl/gallium-data-full.sql.gz` (Casper demo).
- Demo credentials: `apps/web/prisma/seed.ts:55-58` (`ADMIN_EMAIL`, `ADMIN_PASSWORD`).
- Docker compose: root `docker-compose.yml`.
- Doc index: `docs/INDEX.md`.
- Architecture overview: `docs/project-intelligence/business-domain.md`.
- AI operational layer: root `AGENTS.md`.
