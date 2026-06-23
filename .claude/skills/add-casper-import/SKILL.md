---
name: add-casper-import
description: Import the Casper ETL dump into the local dev PostgreSQL with idempotent seed. Use when you need a realistic demo dataset (beneficiaries, documents, notes, audit trail) in dev, or when seeding a fresh clone of the repo. Project-specific because the dump path, container name, and admin credentials live in this repo's `apps/web/prisma/casper-etl/` and the manifest is the source of truth for what "imported correctly" means.
---

# Add Casper Import

Import the Casper ETL SQL dump into the local `ga10-postgres` container and wire the imported users to staff roles. Read-only against prod.

## When to Use

- New dev clone, fresh `docker compose up -d`.
- A teammate reports "the dev DB looks empty" — re-run to top up.
- After `docker-dev-reset` if you want demo data (skip for clean-slate work).
- After a schema migration that adds columns Casper doesn't populate (acceptable — old rows backfill to NULL).

## Inputs

- Working `docker compose` stack (postgres + redis + minio running).
- The Casper dump at `apps/web/prisma/casper-etl/gallium-data-full.sql.gz`.
- The manifest at `apps/web/prisma/casper-etl/MANIFEST.md` (table + row counts).
- Source date of the dump (first line of `MANIFEST.md` or `git log --follow apps/web/prisma/casper-etl/gallium-data-full.sql.gz`).

## Output

- Same `ga10` schema, now populated with the Casper snapshot.
- A `casper-admin@example.com / changeme` login that works on `localhost:3650`.

## Workflow

1. **Verify stack is up** — `docker compose ps` must show `ga10-postgres` as `healthy`. If not, run `docker-dev-reset` first or `docker compose up -d postgres`.
2. **Read the manifest** — `apps/web/prisma/casper-etl/MANIFEST.md`. Note the expected row counts per table; you'll compare in step 5.
3. **Stream the dump into postgres** (idempotent — skips conflicts via `ON_ERROR_STOP=0`):
   ```bash
   gunzip -kc apps/web/prisma/casper-etl/gallium-data-full.sql.gz \
     | docker exec -i ga10-postgres psql -U ga10 -d ga10 -q -v ON_ERROR_STOP=0
   ```
   `-q` suppresses the row-by-row noise; `ON_ERROR_STOP=0` keeps going on `duplicate key` / FK mismatches so the import is incremental.
4. **Map users to staff roles** — `pnpm --filter @ga10/web db:seed:users-roles`. This populates the `casbin` policy table so the imported `casper-admin@example.com` can log in.
5. **Verify row counts** — for each table in the manifest, run:
   ```bash
   docker exec ga10-postgres psql -U ga10 -d ga10 -t -c "SELECT count(*) FROM <table>;"
   ```
   Diff against the manifest. Drift > 5% on `beneficiaries` or `documents` is a red flag — check `psql` output for FK errors before assuming the dump is bad.
6. **Smoke login** — `pnpm --filter @ga10/web dev` (or full `pnpm dev`), open `http://localhost:3650`, log in as `casper-admin@example.com / changeme`. Land on the dashboard with a non-empty beneficiary list.

## Project Conventions

- **Never run against prod.** Casper is a snapshot of synthetic data; importing it into prod will destroy real records. The script is intentionally NOT idempotent against a real DB — only against empty / Casper-shaped schemas.
- **Never `prisma migrate reset` before this.** The import is incremental and tolerates existing rows; a reset would wipe the local-only rows the user has been working with.
- **Log the source date** in your PR description: "Casper import 2026-04-15". Reviewers need to know how stale the demo data is.
- The Casper admin password (`changeme`) is a known-public dev credential. Do not rotate it; every dev needs the same one to share repro steps.
- If `gunzip -kc` fails with "unexpected end of file", the gzip is truncated — `git checkout apps/web/prisma/casper-etl/gallium-data-full.sql.gz` and retry.

## Reference

- Dump + manifest: `apps/web/prisma/casper-etl/`
- Stack reset workflow: `.claude/skills/docker-dev-reset/SKILL.md`
- Seeder scripts: `apps/web/package.json` → `db:seed`, `db:seed:users-roles`, `db:seed-i18n`
- Local login: `casper-admin@example.com` / `changeme`
