---
description: Full-app QA audit using the project's OWN tooling (ga10-doctor, Vitest, Playwright, Prisma) + Playwright MCP. Scans the app and produces one severity-ranked report in flow order DB → Functional → UX → UI. Run on demand — before a release, after a big merge, or to vet a branch. Deterministic by default; `deep` adds an adversarial multi-agent pass. Sibling of qa-audit-external (which uses external QA skills) — run both to compare coverage.
---

# QA Audit — Native

A full-app QA audit that reviews the application end-to-end with the **project's own
tooling** and emits **one consolidated report** (`QA-REPORT.native.md`) listing every
issue, ranked by severity, walked in the fixed flow order: **DB → Functional → UX → UI**.

The report and every screenshot land in a single **timestamped output folder**
(`qa-output/native-<finish-timestamp>/`), never the repo root — see **Output location**.

Run it whenever you need confidence: before a release, after a large merge, or to vet
a feature branch. It is **not** tied to releases.

Two modes (chosen by the invocation arg):

- **default** (`/qa-audit-native`) — deterministic pipeline. Reuses existing tooling
  (`ga10-doctor`, `typecheck`, `test`, `test:e2e`, Prisma) + Playwright MCP. Same input
  → same report. CI-safe; a P0 means **do not ship**.
- **deep** (`/qa-audit-native deep`) — runs the default pipeline, then layers an
  adversarial multi-agent audit (Workflow) that hunts semantic bugs the static checks
  can't anticipate (combined-filter breakage, modal z-index, cross-browser, typography
  drift). Slower, token-heavy — use for major checkpoints only.

> **Sibling skill:** `/qa-audit-external` runs the **same flow + same report shape** but
> with the recommended **external** QA skills/MCP instead of native tooling. Run both and
> diff `QA-REPORT.native.md` vs `QA-REPORT.external.md` to see where coverage differs.

> Stack facts (verify against code if stale): web app = `@ga10/web`, dev/e2e port
> **3650**, ~565 route handlers under `apps/web/src/app/api/**/route.ts`, Vitest units,
> Playwright e2e in `apps/web/e2e/*.spec.ts` (base URL `E2E_BASE_URL` →
> `http://localhost:3650`), Prisma schema `apps/web/prisma/schema.prisma`, i18n in
> `apps/web/messages/*.json` (en/es/fr/de/it/pt/ar; untranslated keys prefixed `[TODO]`).

## Inputs

- **mode**: empty (default) | `deep`. Anything containing "deep" → deep mode.
- Writes the report **and screenshots** to a timestamped folder — see **Output location**.

## Output location

All artifacts of a run — the report **and** every screenshot — go in **one timestamped
folder**, never the repo root:

```
qa-output/native-<YYYY-MM-DD_HH-mm-ss>/
  QA-REPORT.native.md
  <screenshots>.png
```

The timestamp is the moment the audit **finished**. Recipe:

1. **At the start**, create a working dir and point all screenshot output at it:
   `New-Item -ItemType Directory -Force qa-output/native-run | Out-Null`
   — save every `browser_take_screenshot` into `qa-output/native-run/`.
2. **When the audit completes**, stamp the finish time and rename the folder:
   `$ts = Get-Date -Format "yyyy-MM-dd_HH-mm-ss"; Rename-Item qa-output/native-run "native-$ts"`
3. **Write** `QA-REPORT.native.md` inside `qa-output/native-$ts/`, with screenshot paths
   relative to that folder.

`qa-output/` is git-ignored — runs are local artifacts, not committed. Never write the
report or screenshots to the repo root.

## Severity rubric

| Sev | Meaning | Ship impact |
| --- | --- | --- |
| **P0** | Broken core flow, data corruption risk, build/typecheck/migration failure, crash | **Blocks ship** |
| **P1** | Functional defect with a workaround, failing non-smoke test, missing validation, UX dead-end | Fix before ship if feasible |
| **P2** | Cosmetic, inconsistency, warning, lint/i18n `[TODO]`, perf nit | Track, non-blocking |

Map raw tool output to severity, don't invent: a `ga10-doctor` ERROR or a failed
`typecheck`/`test`/migration = **P0**; a `doctor` WARN or `knip`/i18n finding = **P2**
unless it breaks a flow.

## Flow (run strictly in this order)

Run each stage, **capture output verbatim**, classify findings, keep a running list. Do
not stop on first failure — collect everything, then report. (Exception: if Stage 1
can't bring up a DB, mark a P0 and skip DB-dependent items, noting they were not run.)

### Stage 0 — Static (cheap, no DB/network)

```
pnpm typecheck                 # any error → P0
pnpm lint                      # errors → P1, style warns → P2
pnpm doctor:json               # parse JSON; ERROR→P0, WARN→P2 (scripts/ga10-doctor)
pnpm knip:check                # unused/missing → P2
pnpm format:check              # → P2
```

### Stage 1 — DB (static + clean ephemeral DB)

Goal: prove migrations apply cleanly from scratch and the schema is coherent. **Use a
clean/ephemeral DB — never touch real data.**

```
pnpm qa:db:json                # validate + schema↔migration drift + destructive-DDL scan (JSON)
pnpm db:reset                  # migrate reset on the dev/ephemeral DB (drift check ran first)
pnpm db:seed                   # seed must succeed → fail = P0
```

- `pnpm qa:db` (`scripts/qa-audit/db-checks.mjs`) is the DB static layer: `prisma
  validate` (fail → P0), schema↔migration **drift** (`migrate diff --exit-code`; drift →
  P0), and a **destructive-DDL scan** of migrations (DROP TABLE/COLUMN/… → P2, surfaced
  for review). Parse `--json`: `error`→P0, `warn`→P2. Exits 1 on any error.
- The drift check uses `DATABASE_URL` as the shadow DB and **resets it** — only point
  this at a **local/ephemeral** DB. It runs before `db:reset`, so the wipe is expected.
  Set `SHADOW_DATABASE_URL` to override.
- `db:reset` is **destructive** (drops the dev DB). Expected for an audit against a
  throwaway DB. Confirm with the user once if the target DB is not local/ephemeral.

### Stage 2 — Functional (tests + API contract)

```
pnpm test                      # unit/integration; any fail → P0/P1 by criticality
pnpm test:e2e                  # Playwright e2e; smoke fail → P0, edge fail → P1
```

Then a targeted API sweep on the **combinations most likely to break** (where
manually-found bugs like "combined filters error the screen" live): for the modules
under review, exercise list endpoints with **stacked query params / filter combinations**
and assert status + response shape. Prefer existing e2e/contract specs; a gap → P1
"missing coverage" finding.

### Stage 3 — UX (Playwright MCP, running app)

Start the app (`pnpm dev:web`, port 3650) if not up, then drive `mcp__playwright__*`
across the key routes and check:

- **Empty / loading / error states** render (no blank screens, no infinite spinner).
- **Keyboard nav & focus**: tab order sane, focus visible, modals trap focus.
- **i18n**: no `[TODO]`-prefixed strings or raw keys leaking to the UI.
- **Dead-ends**: every primary action has a success/failure outcome.

### Stage 4 — UI (Playwright MCP, visual)

Across the same routes:

- **Screenshots per route** (`browser_take_screenshot`) for evidence — save into the run's
  output folder (`qa-output/native-run/`, see **Output location**), not the repo root.
- **Modal stacking / z-index**: open each modal, confirm it sits above tables/headers
  (known failure mode — "modal under the table").
- **Typography consistency**: font-size/weight consistent between page and modal
  (known failure mode — "bigger letters in modal").
- **Console clean**: `browser_console_messages` — no errors/warnings.
- **Cross-context**: if risky, repeat key routes in a second engine (the Playwright
  config already runs chrome/firefox/webkit/mobile/portal locally).

## Report format — `qa-output/native-<finish-timestamp>/QA-REPORT.native.md`

Always write this exact structure (model fills it in). Sort each section by severity.
The structure is **shared with `qa-audit-external`** so the two reports diff cleanly.

```markdown
# QA Audit Report (native tooling)

- **Mode:** default | deep
- **Branch / commit:** <branch> @ <short-sha>
- **Verdict:** ✅ READY | ⚠️ READY WITH RISKS | ⛔ BLOCKED (n× P0)

## Summary
| Layer | P0 | P1 | P2 |
| --- | --- | --- | --- |
| DB | … | … | … |
| Functional | … | … | … |
| UX | … | … | … |
| UI | … | … | … |

## 1. DB
- [P0] <title> — <evidence: command + output excerpt> — `path:line`
…

## 2. Functional
…

## 3. UX
…

## 4. UI
- [P1] Modal under table on /reports/templates — screenshot: <path> — repro: …
…

## Not run / skipped
- <stage/item> — <why>
```

The **Verdict** is `⛔ BLOCKED` if any P0 exists, `⚠️` if only P1, else `✅`.

## Deep mode (`deep` arg)

After the default pipeline completes, launch an adversarial audit via the **Workflow**
tool (explicit opt-in via the `deep` arg — allowed). Fan out one finder per layer, verify
each finding adversarially to kill false positives, merge into the **same**
`QA-REPORT.native.md` in the run's output folder (mark deep-only findings with a `🔬` tag).

Sketch the script to author at run time:

- `phase('DB')` → 1 agent reads `schema.prisma` + migrations + real queries → integrity/drift/param findings.
- `phase('Functional')` → N agents (one per touched module/endpoint group) → filter combinations, contracts, auth, edge cases.
- `phase('UX/UI')` → agents using Playwright MCP → route walkthroughs, modal/z-index, typography, console, cross-engine.
- `phase('Verify')` → for each finding, 2–3 adversarial verifiers (default "refuted" if uncertain); keep only majority-confirmed.
- `phase('Report')` → consolidate into the report structure above.

Use `schema:` on every agent for structured findings (`{layer, severity, title,
evidence, path, repro}`), `pipeline()` by default, a `parallel()` barrier only before the
final merge. Scale finder/verifier counts to the change size.

## Rules

- `.claude/rules/prompts-confirmation.md` — don't ask to proceed; the only confirmation
  is Stage 1's destructive `db:reset` if the DB target isn't clearly local/ephemeral.
- **Never commit or push** — leave findings/changes in the working tree; the user
  authorizes git ops explicitly.
- Never report a finding without **evidence** (command output excerpt, file:line, or
  screenshot path). No evidence → label as hypothesis or drop it.
- Classify by the rubric — don't inflate WARNs to P0 or bury a crash as P2.
- Reuse existing scripts/specs; only add coverage when you find a real gap.

## Validation (the skill worked if…)

- `qa-output/native-<finish-timestamp>/QA-REPORT.native.md` exists, follows the structure,
  every finding has evidence; screenshots sit in the same folder; repo root is left clean.
- Verdict matches the P0 count.
- In CI, the gate exits non-zero when a P0 is present (default mode = deterministic).
