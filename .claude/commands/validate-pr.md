---
description: Validate an open PR against the project's dev standards in an isolated worktree (gate + standards review)
argument-hint: <pr-number>
allowed-tools: Bash, Read, Grep, Glob, Agent
---

You are validating **PR #$1** in this repo against the project's development standards, and producing an evidence-based verdict. The PR number is `$1` (if empty, ask the user for it before doing anything).

## Hard rules (read first)

- This is a **SHARED git clone** that other sessions may be using. You MUST NOT modify the main working tree, `checkout`, `stash`, `reset`, or commit on it. Do ALL work in an **isolated `git worktree` under `/tmp`**, and remove it when done.
- Verify every claim against the **actual code**, not the PR description. Cite findings as `file:line`.
- Read-only on GitHub: do not merge, comment, or push unless the user explicitly asks in a follow-up.

## Step 1 — Set up an isolated worktree

```bash
git fetch origin -q
BR=$(gh pr view $1 --json headRefName -q .headRefName)
echo "PR #$1 head branch: $BR"
gh pr view $1 --json title,baseRefName,additions,deletions,changedFiles,mergeable,mergeStateStatus,isDraft \
  -q '"\(.title)\nbase=\(.baseRefName) mergeable=\(.mergeable)/\(.mergeStateStatus) draft=\(.isDraft) files=\(.changedFiles) +\(.additions)/-\(.deletions)"'
WT=/tmp/validate-pr-$1
git worktree add -q "$WT" --detach "origin/$BR"
```

Note the changed files for scoping: `git -C "$WT" diff --name-status "origin/$(gh pr view $1 --json baseRefName -q .baseRefName)...origin/$BR"`.

## Step 2 — Read the standards that apply

- Root `AGENTS.md` and `.claude/CLAUDE.md`.
- Every `.claude/rules/*.md` whose `paths:` glob matches a changed file (especially `server-layer.md`, `i18n.md`, `testing.md`).
- The local `AGENTS.md` nearest each changed area.

## Step 3 — Deterministic gate (run inside `$WT`)

These need no external services. Run each and capture pass/fail:

```bash
cd "$WT"
pnpm install --frozen-lockfile
pnpm --filter @ga10/web exec prisma generate --schema=./prisma/schema.prisma
pnpm --filter @ga10/mcp-runtime build
pnpm exec biome check .                 # lint/format
pnpm -r typecheck                       # or per-app: cd apps/web && pnpm typecheck (NODE_OPTIONS=--max-old-space-size=6144 if it OOMs)
pnpm -r test                            # unit tests
```

If `next build` is part of the check, give it stub env (same as `.github/workflows/deploy.yml` "Build Next.js": placeholder DATABASE_URL/REDIS_URL/JWT_SECRET≥32/MINIO_*, NODE_ENV=production, NODE_OPTIONS=--max-old-space-size=6144).

## Step 4 — E2E against a PRODUCTION build (best-effort)

Local `pnpm dev` E2E is flaky (turbopack cold-compile / corrupt chunks). Only run E2E against a **prebuilt prod server**, mirroring `.github/workflows/e2e.yml`:

1. Needs Postgres (pgvector) + Redis + MinIO reachable, plus a seeded DB. If local services are NOT up, **skip E2E and say so explicitly** — do not fake a pass; CI's E2E (release PR + biweekly) covers it.
2. If up: `prisma migrate deploy` + `tsx prisma/seed.ts`, then build with `ENABLE_SW=0` (so verify-sw skips and no SW breaks headless), then run `pnpm test:e2e` with `NODE_ENV=test COOKIE_SECURE=false E2E_BASE_URL=http://localhost:3650` (the playwright config serves `pnpm start` in CI mode). Login fixture defaults: `super_admin@example.com` / `sample`.

## Step 5 — Standards review (verify against code)

Check and cite each:

1. **No `any`** without `// AI: any allowed because <reason>`.
2. **i18n**: no hardcoded user-visible strings; every `t()` key resolves; keys present in ALL locales (`messages/*.json`); flag `[TODO]` stubs and confirm the publish plan.
3. **Server/client separation**: `src/server/*` must not import `src/lib/*` (client) and vice versa; no server-only imports leaking into client bundles.
4. **3-layer architecture**: route handlers must NOT import `@/server/prisma` directly — go through a service; no business logic in route handlers.
5. **AGENTS.md** updated when directory structure changes (new dirs need a local AGENTS.md; enumerated layout lists updated).
6. **Templates/patterns**: new files follow `_templates/` and existing conventions.
7. **Tests** present/updated for new behavior (`testing.md`), incl. security-critical logic.
8. **Migrations**: destructive ops use `IF EXISTS`, are documented and intentional; additive migrations are safe; note any post-deploy action (seed/ACL).
9. **Repo hygiene**: no scratch/local files committed (`.claude/settings.local.json`, `.superpowers/`, brainstorm/scratch, build-mode files).
10. **Security on mutations**: Zod `.strict()` + `withAuth({ csrf: true })`; authorization enforced **server-side** (not just hidden in UI); secrets/credentials never logged.

For large/multi-area diffs, dispatch the review across parallel sub-agents (one per area) with the Agent tool, instructing each to use read-only git (`git show origin/<branch>:path`) and cite `file:line`.

## Step 6 — Report and clean up

Output:
- **VERDICT**: APTO / APTO CON NITS / NO MERGEABLE (with reasons).
- **Gate results**: biome / typecheck / unit / build / E2E (or "E2E skipped — local services down").
- **MUST-FIX** (verified, `file:line`).
- **SHOULD-FIX / nits**.
- **What's GOOD** (verified).
- Anything you could NOT verify and why.

Then remove the worktree:

```bash
cd /home/abel/tutator-dev/gallium/gallium-10
git worktree remove "$WT" --force
git worktree prune
```

Do not merge or comment on GitHub unless the user asks in a follow-up.
