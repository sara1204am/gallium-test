---
name: understand-module
description: Quickly produce a one-page map of an existing module — files, entry points, data flow, public API, risks, tests, owner. Project-specific because it knows the monorepo layout, the AGENTS.md / CODEOWNERS lookup convention, the typical entry-point files per layer (route.ts / page.tsx / server action / worker job), and what "load-bearing" means here (Prisma adapter for casbin, raw `ws` server in the worker, OPFS shim in the PWA). Use when picking up a module cold, before a refactor PR, or when handing work off to a new contributor.
---

# Understand Module

Read-only mapping of a module so you (or a new dev) can work on it without re-reading the whole tree. Produces markdown the user can paste into an AGENTS.md or a PR description.

## When to Use

- Picking up a module you've never touched ("explain how `apps/web/src/server/services/beneficiaries/` works in 5 minutes").
- Before a non-trivial refactor — surface the load-bearing files you must not break.
- Onboarding a new contributor — they read this map, then the source.
- Handoff at end of a feature branch.

## Inputs

- Module path (e.g. `apps/web/src/server/services/beneficiaries/`, `apps/web/src/components/forms/`, `apps/worker/src/jobs/ocr/`).

## Output

A markdown report (~80–150 lines) with these sections:

- **Purpose** — 1 sentence.
- **Files** — table: `path | role | key exports`.
- **Entry points** — list of route handlers / pages / server actions / worker jobs / scheduled tasks that touch this module.
- **Data flow** — where input comes from (request, queue, WS, scheduled tick), where output goes (DB, S3, WS broadcast, return value).
- **Public API** — the functions/components/types a caller can import.
- **Risks** — TODOs, known bugs, recent churn, hard-to-refactor seams.
- **Tests** — where they live and what behaviors they assert.
- **Owner** — AGENTS.md (if any), most-recent commit author(s), CODEOWNERS entry (if any).

## Workflow

1. **List the files** — `ls -la <path>`. Use `tree <path> -L 3` if available (ignore `node_modules`, `.next`, `dist`, `__snapshots__`).
2. **Classify each file by role**:
   - `route.ts` → route handler.
   - `page.tsx` / `layout.tsx` → RSC entry.
   - `*.service.ts` → business logic.
   - `*.schema.ts` (Zod) → input validation.
   - `*.test.ts` / `__tests__/` → tests.
   - `*.worker.ts` / inside `apps/worker/` → background job.
   - everything else → utility or type.
3. **Find the entry points** — `rg -l "from ['\"]<module-path>" apps/ packages/ --files-with-matches`. For each importer, decide if it's a consumer (calls the module) or a peer (sibling module). Only consumers count as "entry points."
4. **Trace the data flow**:
   - Read the route handler's request → response shape.
   - Read the service function's DB queries + external calls.
   - For worker modules, find the BullMQ queue registration in `apps/worker/src/queues/` and the consumer in `apps/worker/src/jobs/<name>/`.
   - Note side effects: `prisma.*.create`, `minio.putObject`, `redis.publish`, `ws.send`.
5. **List the public API** — the named exports. `rg "^export (function|const|class|type|interface) \w+" <path>`.
6. **Mine for risks**:
   - `rg "TODO|FIXME|XXX|HACK" <path>` — flagged work.
   - `git log --oneline -20 -- <path>` — recent churn (more than 10 commits in 30 days = instability flag).
   - `rg "@deprecated" <path>` — known deprecations.
   - Hard-to-refactor seams to call out: Prisma adapter for casbin, raw `ws` server in worker, OPFS shim in PWA, Next.js route handlers that return non-200 on partial success.
7. **Find the tests**:
   - Co-located: `*.test.ts` next to source.
   - Folder: `__tests__/`.
   - E2E: `apps/web/e2e/` if the module has a UI surface.
   Note the test runner per file (Vitest unit, Playwright e2e).
8. **Identify the owner**:
   - Look for `AGENTS.md` at the module root and one level up.
   - `git log -5 --format="%an <%ae>" -- <path>` for recent authors.
   - `CODEOWNERS` at the repo root — match the path prefix.
9. **Write the report** to `tmp/understand-<module-slug>.md`. Print a one-screen summary in chat.

## Project Conventions

- **Read-only.** Do not modify any source file during this workflow — only the tmp report.
- **Always include "do not change" markers** for known load-bearing seams (Prisma adapter for casbin, raw `ws` handshake, Next.js auth middleware). A new dev will not know.
- **Cite file:line for every claim** — "the route handler calls `service.findById(2)` at `apps/web/src/server/services/beneficiaries/service.ts:142`" beats "the service has a findById function."
- **One screen is the goal.** If the report exceeds 200 lines, you've gone too deep — link to the source instead.
- **Mark speculation explicitly** — "likely," "probably," "unverified" — when the code doesn't prove a claim. Confidence levels help the next reader.
- **Output is markdown** — the user pastes it into their editor. Use code spans for file paths; no fancy formatting.

## Anti-Patterns

- ❌ Re-explaining what the code already says clearly ("this function loops over beneficiaries").
- ❌ Speculating about intent without reading the file. If the file doesn't tell you, write "unclear" — the user can ask.
- ❌ Generating the report before reading the route handler — you'll guess wrong about entry points.
- ❌ Treating "no tests" as "no coverage" — Playwright e2e tests at `apps/web/e2e/` cover many modules indirectly. Check before declaring "untested."

## Reference

- Module template to seed the output: `.claude/skills/document-module/SKILL.md`
- Project layout: `AGENTS.md` (root) — "Topology" + "Tech Stack"
- ADRs for context: `docs/project-intelligence/adr-index.md`
- Ownership signal: `CODEOWNERS` (root) — if present
