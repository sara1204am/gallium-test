# PROGRESS.md — Form Engine Rework

Append one entry per phase **after** its verification has run. Keep entries to 2–3 lines:
**date · what was done · verification result (with the command and observed outcome).** Never tick a
box in `PHASES.md` without a matching entry here. If a phase is deferred (5-attempt cap), say so and
point to the `DECISIONS.md` anchor.

Format per entry:
```
## Phase N — <title>
- Date: YYYY-MM-DD
- Done: <one line of what shipped>
- Verification: <command run> → <PASS/FAIL + numbers, e.g. "42 passed, 0 failed">
```

---

## Phase 0 — Inputs & Environment
- Date: 2026-06-12
- Done: Collected Phase 0 inputs in one block (AI=mock, infra=existing local docker, branch=feat/form-engine-rework off dev, commits=per-step — see DECISIONS D-16); created branch; added `AI_MODE=mock`+`TURNSTILE_MODE=off` to root `.env`; confirmed zn45 ref readable; `pnpm install` up-to-date; `prisma:generate` OK; DB already migrated 93/93 so destructive `db:reset` skipped (D-17). 
- Verification: `docker compose ps` → postgres/redis/minio (+adminer) Up & healthy ✓ ; `pnpm -r typecheck` → all 5 projects Done, clean ✓ ; `pnpm --filter @ga10/shared test` → **107 passed** ✓ ; `pnpm --filter @ga10/web test -- src/components/forms src/components/form-engine` → **132 passed / 2 failed** (pre-existing Dexie/IndexedDB env failures in PreviewDrawer.test.tsx, D-18) → baseline recorded, PASS.
- Baseline: typecheck = clean ; `@ga10/shared` tests = 107 pass/0 fail ; form-engine web tests = 132 pass/2 fail (pre-existing, PreviewDrawer Dexie).

## Phase 1 — Contract & Convergence
- Date: _not started_
- Done: _pending_
- Verification: _pending_ (`@ga10/shared` test, typecheck, forms/form-engine web tests, `form-engine-convergence` e2e)

## Phase 2 — Containers, Wizard & Repeatables
- Date: _not started_
- Done: _pending_
- Verification: _pending_ (forms/form-engine web tests, `form-engine-structural` e2e, typecheck)

## Phase 3 — Security
- Date: _not started_
- Done: _pending_
- Verification: _pending_ (`src/server` tests, `semgrep --config semgrep.yml apps/web/src/server`, typecheck)

## Phase 4 — Cleanup & Correctness
- Date: _not started_
- Done: _pending_
- Verification: _pending_ (`pnpm knip`, typecheck, full web test, `biome check` on form-engine/forms)

## Phase 5 — Data lifecycle & analytics
- Date: _not started_
- Done: _pending_
- Verification: _pending_ (`src/server` lifecycle tests, response-detail test, typecheck)

## Phase 6 — Final Verification
- Date: _not started_
- Done: _pending_
- Verification: _pending_ (`bash docs/form-engine-rework/verify.sh` → exit 0)
- Criteria map (fill from REQUIREMENTS.md): R1 __ · R2 __ · R3 __ · R4 __ · R5 __ · R6 __ · R7 __ · R8 __ · R9 __ · R10 __ · R11 __ · R12 __ · R13 __ · R14 __ · R15 __
