---
description: Run the full pnpm quality gate (typecheck + lint + coverage + knip + audit) and report a clear pass/fail with the first actionable failures
argument-hint: ""
allowed-tools: Bash, Read
---

You are running the project's **full quality gate** and giving a clear pass/fail verdict. **Read-only**: you run the gate and explain failures, you do **NOT** fix code here (use `/change` for that).

**Heads-up to give the user first:** this is the slow one. `pnpm quality` runs typecheck → lint → test with coverage → knip (dead code/deps) → `pnpm audit` (vulnerabilities), all in sequence. Expect several minutes.

## Step 1 — Run the gate

```bash
NODE_OPTIONS='--max-old-space-size=6144' pnpm quality
```

(`quality` = `pnpm typecheck && pnpm lint && pnpm test:coverage && knip && pnpm audit --prod --audit-level high`, per the root `package.json`. The `&&` chain stops at the first failing stage — that stage is your headline.)

If it OOMs or you want to isolate which stage failed, you may re-run a single stage: `pnpm typecheck`, `pnpm lint`, `pnpm test:coverage`, `pnpm knip:check`, or `pnpm audit --prod --audit-level high`.

## Step 2 — Report

Do **not** paste the raw wall of output. Instead:

- **VERDICT**: ✅ PASS (gate green) or ❌ FAIL (which stage).
- **Stage results** — one line each: typecheck / lint / test+coverage / knip / audit → pass / fail / not-reached (`&&` short-circuits, so later stages may not have run).
- **First actionable failures** — for the failing stage, surface the first few concrete items with `file:line` (the TS error, the lint rule, the failing test name, the unused export/dep, the CVE package). Aim for the 3–5 a developer would fix first, not the full list.
- **Next step**: e.g. "fix these and re-run `/quality`", or route the fix through `/change`.

Hard rule: only call it PASS if the command exited `0`. A stage that never ran (short-circuited) is **not** a pass — label it "not reached".
