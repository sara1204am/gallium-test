---
name: docker-dev-reset
description: Reset the local dev stack (Postgres + Redis + MinIO) to a known-clean state and re-seed it. Project-specific because it knows the container names (`ga10-postgres`, `ga10-redis`, `ga10-minio`), the seeder script order, and the local backup convention (`tmp/dev-db-<date>.sql.gz`). Use when the dev DB is in an inconsistent state, after a destructive migration rehearsal, or when onboarding a new clone.
---

# Docker Dev Reset

Drops all local dev container data, recreates the stack, runs migrations + seeds, and (optionally) imports the Casper demo data. Destructive — always confirm with the user before running.

## When to Use

- The local DB has drifted out of sync with `prisma/schema.prisma` after a botched migration rehearsal.
- A teammate's branch rebased onto a destructive migration and `pnpm dev` blows up on FK errors.
- First-time onboarding: "I cloned the repo, `pnpm install` is done, give me a working DB."
- After `add-prisma-migration` if you intentionally ran `prisma migrate reset` and want a clean baseline.

## Inputs

- Explicit user confirmation: this **destroys all local Postgres, Redis, and MinIO data**.
- A best-effort backup target: `tmp/dev-db-<date>.sql.gz` (auto-skip if the dump is >2 GB or the previous backup is <24 h old).

## Output

- Empty `ga10` schema with all migrations applied.
- Seed data: demo roles, default i18n keys, demo users.
- (Optional) Casper ETL snapshot loaded.
- Both `web` and `worker` running locally with `localhost:3650` reachable.

## Workflow

1. **Confirm with the user** — print a one-line summary of what gets dropped (local Postgres data, local Redis data, local MinIO buckets) and wait for `go`. Never auto-run.
2. **Best-effort backup** — `mkdir -p tmp && docker exec ga10-postgres pg_dump -U ga10 ga10 | gzip > tmp/dev-db-$(date +%F).sql.gz`. If the dump fails or the file is empty, warn and continue — the user already approved the drop.
3. **Drop volumes** — `docker compose down -v`. The `-v` is critical; without it the old data survives.
4. **Recreate** — `docker compose up -d`. Wait for `docker compose ps` to show all three services (`ga10-postgres`, `ga10-redis`, `ga10-minio`) as `healthy`. Poll with a short timeout; do not proceed until they're up.
5. **Migrate + seed** — in this exact order:
   ```bash
   pnpm --filter @ga10/web db:migrate      # apply all migrations
   pnpm --filter @ga10/web db:seed          # seed roles + demo users
   pnpm --filter @ga10/web db:seed-i18n     # populate the translation table
   ```
6. **(Optional) Casper demo data** — only if the user asks. Run `.claude/skills/add-casper-import/SKILL.md` workflow. Skip for clean-slate feature work — Casper adds ~30 s and 100 k rows you'll never look at.
7. **Boot the apps** — `pnpm -w dev` (concurrently starts web on `:3650` and worker). Tail the logs for 5 s; if anything throws, do not claim success.

## Project Conventions

- **Always ask before step 3.** The `-v` is not undoable. If the user is mid-feature, point them at `prisma migrate resolve` instead — it's cheaper.
- **MinIO buckets** — the reset wipes MinIO too. If `tmp/dev-uploads/` exists (manual test files), ask before dropping. The default seed re-creates the buckets.
- **Backup retention** — keep at most the last 3 `tmp/dev-db-*.sql.gz`. Delete the rest in the same turn if you're being tidy.
- **Never run on the prod container** — `docker compose -f docker-compose.prod.yml` is a different stack. Refuse if asked.
- **If `docker compose down -v` hangs >30 s** — check for orphan processes: `docker ps -a | grep ga10`. `docker compose kill` first, then re-run.

## Reference

- Container names: `docker-compose.yml` (root)
- Seed scripts: `apps/web/package.json` → `db:migrate`, `db:seed`, `db:seed-i18n`
- Casper import: `.claude/skills/add-casper-import/SKILL.md`
- Project safety rules: `AGENTS.md` (root) — "no `prisma migrate reset` without explicit confirmation"
