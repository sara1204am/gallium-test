---
description: One-shot, plain-language repo health snapshot for a non-technical owner (doctor + docs + orchestration, optional quality)
argument-hint: "[full]  (add \"full\" to also run the slow pnpm quality)"
allowed-tools: Bash, Read
---

You are giving the repo owner a **plain-language health snapshot**. This is **read-only** — you run checks and explain them, you do **NOT** fix anything. If something is broken, say so and point at `/quality` or `/change`, don't edit code here.

## What this command does

Runs the fast, service-free health checks and translates each into a PASS / ATTENTION verdict a non-technical owner can act on. The slow full quality gate is **opt-in** (pass `full` as `$1`).

## Step 1 — Run the fast checks

Run each from the repo root and capture exit code + the last ~15 lines of output. They need no database/Redis/MinIO.

```bash
pnpm doctor            # repo health scan (scripts/ga10-doctor) — exits 1 on any ERROR
pnpm docs:check        # are the auto-generated docs/inventories up to date?
pnpm orchestration:check   # is orchestration-config.md in sync with the codebase?
```

Each is a documented script in the root `package.json`. Exit code `0` = PASS, non-zero = ATTENTION.

## Step 2 — Quality (only if `$1` == "full")

If, and only if, the user passed `full`, also run the full gate. **Warn first** that it is slow (typecheck + lint + coverage + knip + audit, several minutes):

```bash
pnpm quality
```

If `$1` is empty, **skip** it and note in the report: "Full code-quality gate not run — say `/health full` or `/quality` to run it."

## Step 3 — Report (plain language)

One block per check. No raw walls of output — surface only the first actionable failure line(s). For each:

- **Check name** (in human terms: "Repo health", "Docs freshness", "Orchestration map", "Code quality")
- **Verdict**: ✅ PASS or ⚠️ ATTENTION
- **What this means**: one sentence a non-technical owner understands.
- **What to do**: the exact next step if ATTENTION (e.g. "run `pnpm docs:generate` to refresh", "open `/quality` for details", "hand to a developer").

End with a one-line overall verdict: **HEALTHY** (all green) or **NEEDS ATTENTION (N items)**.

Hard rule: never call it HEALTHY if any check exited non-zero. Report exactly what ran and what was skipped.
