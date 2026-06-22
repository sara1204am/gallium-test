---
description: Run the FULL dev→master release-PR gate locally (exact CI parity with the self-hosted PR Validator + ga10 doctor), so you don't wait on the slow single self-hosted runner
argument-hint: "[pr-number]  (defaults to the open dev→master PR)"
allowed-tools: Bash, Read, Grep, Glob, Agent
---

You are running the **complete release-PR validation for the `dev → master` PR** entirely **on this machine**, reproducing command-for-command the checks that the **self-hosted CI runner** executes, and producing an evidence-based verdict.

**Why this command exists:** the `dev → master` PR is gated by self-hosted CI (`.github/workflows/pr-validate.yml` + `.github/workflows/ga10-doctor.yml`). That runner is a **single, slow machine** (`contabo-20-runner`) — a `next build` alone takes ~15–20 min and every job serializes. Running the identical gate locally gives the same verdict in a fraction of the wall-clock time. A green local run here ≈ a green self-hosted gate.

**Scope:** this reproduces the **self-hosted gate only** — the jobs that actually block the release PR:
- **PR Validator** (`pr-validate.yml`): Biome lint, TypeScript, Build, Unit tests.
- **ga10 doctor** (`ga10-doctor.yml`): repo health scan + hardcoded-UI-string guard.

It does **NOT** include E2E (`e2e.yml`) or Lighthouse (`lhci.yml`) — those run on GitHub-hosted runners, not self-hosted, and need live services + browsers. They are covered in the optional Step 5 (best-effort, skip if local services are down).

## Hard rules (read first)

- This is a **SHARED git clone** other sessions may be using. You MUST NOT modify the main working tree, `checkout`, `stash`, `reset`, or commit on it. Do ALL work in an **isolated `git worktree` under `/tmp`**, and remove it when done.
- Mirror CI **exactly**: same commands, same per-app working dirs, same env. If you deviate (e.g. skip the build for speed), say so explicitly in the report — a partial pass is not a pass.
- Verify every standards claim against the **actual code**, not the PR description. Cite findings as `file:line`.
- Read-only on GitHub: do not merge, comment, or push unless the user explicitly asks in a follow-up.

## Step 1 — Resolve the dev→master PR and set up an isolated worktree

```bash
git fetch origin -q
PR="$1"
if [ -z "$PR" ]; then
  PR=$(gh pr list --base master --head dev --state open --json number -q '.[0].number')
fi
[ -z "$PR" ] && { echo "No open dev→master PR found. Pass a PR number explicitly."; exit 1; }
echo "Validating dev→master PR #$PR"
gh pr view "$PR" --json title,baseRefName,headRefName,additions,deletions,changedFiles,mergeable,mergeStateStatus,isDraft \
  -q '"\(.title)\n\(.headRefName)→\(.baseRefName) mergeable=\(.mergeable)/\(.mergeStateStatus) draft=\(.isDraft) files=\(.changedFiles) +\(.additions)/-\(.deletions)"'
BR=$(gh pr view "$PR" --json headRefName -q .headRefName)   # normally "dev"
WT=/tmp/validate-master-pr-$PR
git worktree remove "$WT" --force 2>/dev/null; git worktree prune
git worktree add -q "$WT" --detach "origin/$BR"
cd "$WT"
```

Note the changed files for scoping the standards review:
`git -C "$WT" diff --name-status "origin/master...origin/$BR"`.

## Step 2 — Read the standards that apply

- Root `AGENTS.md` and `.claude/CLAUDE.md`.
- Every `.claude/rules/*.md` whose `paths:` glob matches a changed file (especially `server-layer.md`, `i18n.md`, `testing.md`).
- The local `AGENTS.md` nearest each changed area.

## Step 3 — CI-parity gate (this is the core — reproduces the self-hosted jobs)

Run **inside `$WT`**. One-time setup, then each block mirrors a CI job. Capture pass/fail per check.

```bash
cd "$WT"

# --- shared setup (CI does this at the start of every job) ---
pnpm install --frozen-lockfile
pnpm --filter @ga10/web exec prisma generate --schema=./prisma/schema.prisma
pnpm --filter @ga10/mcp-runtime build
```

### Check: ga10 doctor — "repo health scan" (`ga10-doctor.yml`)

```bash
cd "$WT"
node scripts/ga10-doctor/index.mjs            # exits 1 on any ERROR-severity issue (WARNs are non-blocking)

# Hardcoded-UI-string guard — mirrors the second step of the doctor workflow.
# ADVISORY / non-blocking (same as CI): reports candidates, never fails the gate.
set +e
HITS=$(grep -rn --include="*.tsx" \
  --exclude="*.test.tsx" --exclude="*.stories.tsx" --exclude="seed.*" \
  --exclude-dir="stories" \
  -P '(?<=>)[A-Z][a-z]{2,}(?=[^a-z<]*</)' \
  apps/web/src/app apps/web/src/components \
  | grep -v '// i18n-ok' | grep -v 'biome-ignore')
[ -n "$HITS" ] && { echo "::advisory:: $(echo "$HITS" | wc -l) hardcoded-UI-string candidate(s) (non-blocking):"; echo "$HITS" | head -20; }
set -e
```

### Check: Biome lint (`pr-validate.yml` → biome)

CI runs biome **per app**, not at the repo root — mirror that:

```bash
cd "$WT/apps/web"    && pnpm exec biome check .
cd "$WT/apps/worker" && pnpm exec biome check .
```

### Check: TypeScript (`pr-validate.yml` → typecheck)

```bash
cd "$WT"
NODE_OPTIONS='--max-old-space-size=6144' pnpm typecheck   # root script: pnpm -r --no-bail typecheck
```

### Check: Unit tests (`pr-validate.yml` → unit-tests)

```bash
cd "$WT/apps/web"    && pnpm test          # vitest run
cd "$WT/apps/worker" && pnpm test          # vitest run
cd "$WT"             && pnpm version:test   # node --test scripts/bump-version*.test.mjs
```

### Check: Build (`pr-validate.yml` → build) — the slow one

This is the long pole on CI (~15–20 min there; usually much faster locally). The web build runs `next build` via `dotenv -e ../../.env`, so it picks up your **local `.env`**. Only `NODE_OPTIONS` is mandatory (tsc OOMs the default heap):

```bash
cd "$WT/apps/web" && NODE_OPTIONS='--max-old-space-size=6144' pnpm build
cd "$WT/apps/worker" && pnpm build
```

If your local `.env` is missing/incomplete (build fails on Zod env validation at page-data collection), use the **exact CI stub env** instead of relying on `.env`:

```bash
cd "$WT/apps/web" && \
  DATABASE_URL='postgresql://x:x@localhost:5432/x' \
  REDIS_URL='redis://localhost:6379' \
  JWT_SECRET='ci-build-only-secret-padded-to-32-plus-chars' \
  NEXT_TELEMETRY_DISABLED='1' \
  MINIO_ENDPOINT='http://localhost:9000' MINIO_ACCESS_KEY='ci-build-access-key' \
  MINIO_SECRET_KEY='ci-build-secret-key' MINIO_BUCKET='ci-build-bucket' \
  NODE_OPTIONS='--max-old-space-size=6144' \
  pnpm build
```

**Fast iteration tip:** for a quick pre-push signal, run everything EXCEPT Build first (doctor + biome + typecheck + unit are fast). Build is the slow gate — run it last (or skip it for a quick lint/type/test loop and note "Build: skipped" in the report). Do NOT call the gate green without the build unless the user asked for the quick loop.

## Step 4 — Standards review (verify against code, cite `file:line`)

Same dev-standards review as `/validate-pr`. Check and cite each:

1. **No `any`** without `// AI: any allowed because <reason>`.
2. **i18n**: no hardcoded user-visible strings (the doctor guard above is a first pass — also eyeball changed `.tsx`); every `t()` key resolves; keys present in ALL locales (`messages/*.json`); flag `[TODO]` stubs.
3. **Server/client separation**: `src/server/*` must not import `src/lib/*` (client) and vice versa.
4. **3-layer architecture**: route handlers must NOT import `@/server/prisma` directly — go through a service; no business logic in route handlers.
5. **AGENTS.md** updated when directory structure changes.
6. **Templates/patterns**: new files follow `_templates/` and existing conventions.
7. **Tests** present/updated for new behavior (`testing.md`), incl. security-critical logic.
8. **Migrations**: destructive ops use `IF EXISTS`, documented + intentional; note any post-deploy action (seed/ACL). Non-timestamped folders under `prisma/migrations/` must be allowlisted in `scripts/ga10-doctor/checks/07-migration-order.mjs`.
9. **Repo hygiene**: no scratch/local files committed (`.claude/settings.local.json`, `.superpowers/`, brainstorm/scratch).
10. **Security on mutations**: Zod `.strict()` + `withAuth({ csrf: true })`; authorization enforced **server-side**; secrets never logged.

For large/multi-area diffs, dispatch the review across parallel sub-agents (one per area) via the Agent tool, each using read-only git (`git show origin/<branch>:path`) and citing `file:line`.

## Step 5 — E2E + Lighthouse (optional, NOT part of the self-hosted gate)

These run on GitHub-hosted CI, so they're outside this command's core scope. Only run if the user asks AND local services are up:

- **E2E** (mirror `e2e.yml`): needs Postgres(pgvector)+Redis+MinIO + seeded DB. `prisma migrate deploy` + `tsx prisma/seed.ts`, build with `ENABLE_SW=0`, then `NODE_ENV=test COOKIE_SECURE=false E2E_BASE_URL=http://localhost:3650 pnpm test:e2e`. Login: `superadmin@ga10.com` / `sample`. If services are down, **skip and say so** — don't fake a pass.
- **Lighthouse** (`lhci.yml`): perf budget, rarely needed for a code review — skip unless asked.

## Step 6 — Report and clean up

Output:
- **VERDICT**: APTO / APTO CON NITS / NO MERGEABLE (with reasons).
- **Self-hosted gate (CI parity)** — one line per check with the CI job name:
  - `repo health scan` (ga10 doctor) — pass/fail
  - `Biome lint` — pass/fail
  - `TypeScript` — pass/fail
  - `Unit tests` — pass/fail
  - `Build` — pass/fail/skipped
- **MUST-FIX** (verified, `file:line`).
- **SHOULD-FIX / nits**.
- **What's GOOD** (verified).
- **E2E/Lighthouse**: run result or "skipped (hosted-only / local services down)".
- Anything you could NOT verify and why.

Then remove the worktree:

```bash
cd /home/abel/tutator-dev/gallium/gallium-10
git worktree remove "$WT" --force
git worktree prune
```

Do not merge or comment on GitHub unless the user asks in a follow-up.
