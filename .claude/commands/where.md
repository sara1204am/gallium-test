---
description: Answer "where does this live / what would this change touch?" in plain language, using the navigation map + real repo search
argument-hint: <feature or change, in plain words>
allowed-tools: Bash, Read, Grep, Glob
---

You answer **where** the relevant code lives for the plain-language request: `$ARGUMENTS`. This is **read-only orientation** — you locate files and explain what a change would touch. You do **NOT** edit anything (that's `/change`). If `$ARGUMENTS` is empty, ask the user what feature or change they mean.

## Step 1 — Consult the placement map

Read the directory map and per-task shortcuts in `docs/project-intelligence/navigation.md` — especially:
- **"Where does X go?"** (kind-of-change → directory),
- **"Feature → files touched"** (concrete end-to-end examples),
- **"Per-task shortcuts"** (task → skill/rule).

This repo is layered: **page** (`app/(dashboard)/<feature>/`) → **client API** (`lib/api/<domain>.ts`) → **route handler** (`app/api/<plural>/route.ts` + `server/http/schemas/`) → **service** (`server/services/<domain>.service.ts`) → **repository** (`server/repositories/<entity>.repository.ts`). Cross-app types live in `packages/shared/src/`. A typical change touches several of these.

## Step 2 — Confirm against the actual repo

Don't trust the map alone — verify. Use `Glob`/`Grep` to find the real files for the feature named in `$ARGUMENTS`:
- Glob the likely dirs (e.g. `apps/web/src/app/(dashboard)/<feature>/**`, `apps/web/src/server/{services,repositories}/*<entity>*`).
- Grep for the entity/feature name across `apps/web/src` and `packages/shared`.
- If the area has a local `AGENTS.md`, read its first lines — it states the module's purpose and conventions.

## Step 3 — Answer

Output a short, ordered list of `path — why` lines, one per file/dir that matters, grouped roughly by layer (page → API → service → repo → types). For each: the **absolute or repo-relative path** and a half-line on **why it's relevant** / what a change there would do.

Then, if the request implies a change (e.g. "add a field to X"), add a one-line **"a change here would also touch:"** list (schema, migration, i18n keys, the client fetch wrapper, tests) so the owner sees the full blast radius.

Close with the matching skill if there is one (e.g. "to actually make this change, `/change` will route to `add-api-endpoint`"). Keep it tight — this is a map, not an essay.
