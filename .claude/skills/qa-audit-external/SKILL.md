---
description: Full-app QA audit using EXTERNAL recommended QA skills/MCP (database-integrity, api-contract-testing, automating-api-testing, vitest-unit-testing, playwright-ui-testing, DBHub MCP). Same flow + same report shape as qa-audit-native, in order DB → Functional → UX → UI, so the two reports diff cleanly. Run on demand to cross-check what the native audit finds. Requires the external skills to be installed (install commands inside).
---

# QA Audit — External

A full-app QA audit that walks the **same flow** as `/qa-audit-native` (**DB → Functional
→ UX → UI**) and writes the **same report structure**, but drives the work through the
recommended **external** QA skills/MCP instead of the project's own tooling. Output:
`QA-REPORT.external.md`, written — with every screenshot — into a single **timestamped
output folder** (`qa-output/external-<finish-timestamp>/`), never the repo root (see
**Output location**).

The whole point is **cross-checking**: run both skills, then diff `QA-REPORT.external.md`
against `QA-REPORT.native.md` to see what each approach catches that the other misses.
For that comparison to be honest, **every external tool that is NOT installed must be
logged under "Not run / skipped"** — never silently substitute native tooling here.

> **Sibling skill:** `/qa-audit-native` runs the same flow with in-repo tooling
> (ga10-doctor, Vitest, Playwright, Prisma). This skill is its external-tooling twin.

## Prerequisites — external skills/MCP

This skill is an **orchestrator over external tools**. The four qaskills below are
**already installed** under `.claude/skills/` (invoke them via the Skill tool). DBHub MCP
is wired in `.mcp.json` but needs a reachable DB + a Claude Code restart. If a tool is
absent at run time, the matching stage records a skip instead of falling back to native
tooling.

Installed (qaskills directory — real skill names; several differ from the original
research aliases, which pointed at non-existent packages):

| Layer | Skill (installed) | Replaces the cited |
| --- | --- | --- |
| Functional | `api-contract-validator` | api-contract-testing (secondsky repo had no such skill) |
| Functional | `playwright-api` (REST+GraphQL) | automating-api-testing |
| Functional | `vitest-testing` | vitest-unit-testing |
| UX/UI | `playwright-e2e` (POM, visual) | playwright-ui-testing |

Re-install / update any of them (the `-y -d` flags are required — the CLI needs them to
run non-interactively and write into our skills dir):

```bash
npx -y @qaskills/cli add api-contract-validator -y -d .claude/skills
npx -y @qaskills/cli add playwright-api          -y -d .claude/skills
npx -y @qaskills/cli add vitest-testing          -y -d .claude/skills
npx -y @qaskills/cli add playwright-e2e          -y -d .claude/skills
```

Not auto-installed (need decisions / credentials):

- **DBHub MCP** (`@bytebase/dbhub`, read-only) — configured in `.mcp.json` with
  `--dsn ${DATABASE_URL}`. Needs `DATABASE_URL` in the env and a **Claude Code restart**
  to load. Points at whatever DB that URL resolves to — keep it local/staging.
- **database-integrity / drizzle-orm-testing** — **no equivalent in the qaskills
  directory** (0 results), and drizzle is N/A (this project uses Prisma). The DB layer's
  external coverage is therefore **DBHub MCP only**; log the rest as skipped.
- **ui-test adversarial (Browserbase)** — **intentionally NOT used.** Decision (2026-06-22):
  the UI/UX layer runs **entirely on local Playwright** (`playwright-e2e`), which already
  covers Chromium/Firefox/WebKit + adversarial states for free. Only revisit Browserbase
  for a specific need it uniquely serves — reproducing a bug on **real** Safari/Chrome (not
  the local engines), **video/replay** evidence, or running in CI without local browsers.
  Until then it is out of scope, not a "skip" — do not list it as missing coverage.

> Stack facts the external tools need: web app = `@ga10/web`, dev/e2e port **3650**,
> ~565 routes `apps/web/src/app/api/**/route.ts`, OpenAPI at `openapi.json` if present,
> Prisma schema `apps/web/prisma/schema.prisma`, i18n `apps/web/messages/*.json`.

## Inputs

- **mode**: empty (default) | `deep`. `deep` → ask each external skill for its deepest/
  adversarial pass (e.g. `playwright-e2e` adversarial UI states, contract fuzzing) where
  supported — all local, no cloud service.
- Writes the report **and screenshots** to a timestamped folder — see **Output location**.

## Output location

All artifacts of a run — the report **and** every screenshot — go in **one timestamped
folder**, never the repo root:

```
qa-output/external-<YYYY-MM-DD_HH-mm-ss>/
  QA-REPORT.external.md
  <screenshots>.png
```

The timestamp is the moment the audit **finished**. Recipe:

1. **At the start**, create a working dir and point all screenshot output at it:
   `New-Item -ItemType Directory -Force qa-output/external-run | Out-Null`
   — save every screenshot (e.g. from `playwright-e2e`) into `qa-output/external-run/`.
2. **When the audit completes**, stamp the finish time and rename the folder:
   `$ts = Get-Date -Format "yyyy-MM-dd_HH-mm-ss"; Rename-Item qa-output/external-run "external-$ts"`
3. **Write** `QA-REPORT.external.md` inside `qa-output/external-$ts/`, with screenshot paths
   relative to that folder.

`qa-output/` is git-ignored — runs are local artifacts, not committed. Keeping the
`native-*` and `external-*` folders side by side under `qa-output/` makes the two reports
easy to diff.

## Severity rubric (identical to native, so reports compare)

| Sev | Meaning |
| --- | --- |
| **P0** | Broken core flow, data corruption risk, contract break, migration/schema failure, crash |
| **P1** | Functional defect with a workaround, failing test, missing validation, UX dead-end |
| **P2** | Cosmetic, inconsistency, warning, i18n `[TODO]`, perf nit |

Translate each external tool's own severity into this scale so the two audits line up.

## Flow (run strictly in this order)

For each stage: confirm the external tool is installed → invoke it (Skill tool with the
fully-qualified `plugin:skill` name, or its MCP) → translate findings into the shared
schema → if absent, log a skip. Collect everything, then report.

### Stage 1 — DB

- **DBHub MCP** (`@bytebase/dbhub`, read-only) — inspect the live schema and validate that
  real queries/migrations are compatible; look for orphan rows and constraint violations
  in existing data. If not connected (no DB / no restart), **skip the DB layer** (logged).
- No qaskills DB-integrity skill exists → DBHub is the only external DB coverage here.

### Stage 2 — Functional / API

- **`api-contract-validator`** — validate endpoints against OpenAPI/Swagger / JSON Schema /
  consumer-driven contracts; flag breaking changes and **combined-filter param** breakage.
- **`playwright-api`** — exercise REST + GraphQL endpoints with `APIRequestContext`: CRUD,
  auth flows, error/edge cases; assert status/headers/JSON.
- **`vitest-testing`** — drive/extend the Vitest suites (Jest-compatible API, ESM, MSW
  mocking, deterministic snapshots) and surface failures.

### Stage 3 — UX  &  Stage 4 — UI

- **`playwright-e2e`** (local only — the sole UI/UX engine here) — run UI flows against the
  app on port 3650 with its Page-Object / fixtures patterns and visual checks. Covers BOTH
  the UX checks (empty/loading/error states, focus, dead-ends) AND the adversarial UI
  states (modal z-index/stacking, overlap, responsive breakpoints, typography/spacing
  consistency, console errors). Uses the local browsers the project already runs
  (Chromium/Firefox/WebKit) — no cloud service.
- Map findings: modal-under-table & modal-typography → UI; dead-ends/empty-states → UX;
  cross-browser divergence → UI (and Functional if the API differs by user-agent).

## Report format — `qa-output/external-<finish-timestamp>/QA-REPORT.external.md`

Same structure as the native report (so they diff), with one extra column noting which
external tool produced each finding and a **Tool coverage** block for honest comparison.

```markdown
# QA Audit Report (external tooling)

- **Mode:** default | deep
- **Branch / commit:** <branch> @ <short-sha>
- **Verdict:** ✅ READY | ⚠️ READY WITH RISKS | ⛔ BLOCKED (n× P0)

## Tool coverage
| Tool | Layer | Installed? | Ran? |
| --- | --- | --- | --- |
| DBHub MCP (@bytebase/dbhub) | DB | yes/no | yes/no |
| api-contract-validator | Functional | … | … |
| playwright-api | Functional | … | … |
| vitest-testing | Functional | … | … |
| playwright-e2e (local, UX + adversarial UI) | UX/UI | … | … |

## Summary
| Layer | P0 | P1 | P2 |
| --- | --- | --- | --- |
| DB | … | … | … |
| Functional | … | … | … |
| UX | … | … | … |
| UI | … | … | … |

## 1. DB
- [P0] <title> — via <tool> — <evidence> — `path:line`
…
## 2. Functional
…
## 3. UX
…
## 4. UI
…

## Not run / skipped
- <tool/stage> — not installed / not applicable (e.g. drizzle-orm-testing → Prisma project)
```

The **Verdict** is `⛔ BLOCKED` if any P0 exists, `⚠️` if only P1, else `✅`.

## Comparing the two audits

After both skills have run, produce a short delta (in the chat, or appended to whichever
report you're discussing):

- **Both found it** — high confidence, fix first.
- **Native only** — likely a static/contract/migration class the external tools don't cover.
- **External only** — likely a runtime/contract/adversarial-UI class the native gate misses.
- **Neither** for a known manual bug → a real coverage gap; add a check/spec to close it.

## Rules

- `.claude/rules/prompts-confirmation.md` — don't ask to proceed; only confirm a
  destructive DB action or sending data off the machine.
- **Never commit or push** — leave findings in the working tree; the user authorizes git.
- **Do not fall back to native tooling.** If an external tool is missing, log the skip —
  silently substituting would corrupt the native-vs-external comparison.
- Everything here runs **local** (qaskills prompts + local Playwright + DBHub on the docker
  DB). If you ever point DBHub at a remote DB, that is outward-facing — confirm first.
- Every finding needs **evidence** + the **tool** that produced it.

## Validation (the skill worked if…)

- `qa-output/external-<finish-timestamp>/QA-REPORT.external.md` exists with the shared
  structure + the Tool coverage table; screenshots sit in the same folder; root is clean.
- Skipped tools are listed honestly (no native fallback).
- Findings are diffable against `QA-REPORT.native.md` by layer and severity.
