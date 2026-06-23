---
name: document-module
description: Generate or refresh the AGENTS.md for an existing module (services, components, route groups, worker handlers). Project-specific because it knows the AGENTS.md template the project uses (Purpose / What lives here / Conventions / Related rules / Related skills / Don't), the cross-linking convention (entry-point → consuming page → related ADR), and the 80–150 line target. Complements `new-module-agents-md` (which only runs right after `new-module` scaffolds a module). Use when a module is un-documented, drifted from reality, or has been recently refactored.
---

# Document Module

Generate or refresh the `AGENTS.md` for a single directory. Read-only against source code — only writes one file. Cross-links the module to its consumers, related rules, and related ADRs.

## When to Use

- A teammate asks "where do I change X?" and the directory has no `AGENTS.md`.
- A module was refactored and the existing `AGENTS.md` is out of date (entry point moved, new tests added, file renamed).
- After a big merge that touched 10+ files in one module — re-read the module, regenerate.
- Periodic audit: `find apps packages -name AGENTS.md -size -1k` flags under-documented modules.

## Inputs

- Module path (e.g. `apps/web/src/server/services/beneficiaries/`).
- Optional: a previous `AGENTS.md` to compare against (for "refresh" mode).

## Output

- One `AGENTS.md` at the module root, ~80–150 lines, following the project's template.
- A list of consumer files (who imports from this module) — printed in chat so the user can verify.

## Workflow

1. **List the module's files** — `ls -la <module-path>`. Skip `node_modules`, `dist`, `.next`, `__snapshots__`.
2. **For each meaningful file, read enough to summarize**:
   - `route.ts` / `page.tsx` → entry point signature, methods, auth requirements.
   - `*.service.ts` → exported functions, their inputs/outputs, side effects.
   - `*.schema.ts` (Zod) → top-level shapes.
   - `*.test.ts` → what behaviors they assert.
   - `AGENTS.md` (if already exists) → diff against current reality.
3. **Identify the entry points** — what the module exposes to the rest of the app:
   - Route Handler (`apps/web/src/app/api/.../route.ts`).
   - RSC page (`apps/web/src/app/.../page.tsx`).
   - Server Action (exported with `'use server'`).
   - Worker job (`apps/worker/src/jobs/...`).
   - Scheduled task (registered with toad-scheduler in `apps/worker/src/scheduler/`).
4. **Find the consumers** — for each export from the module, `rg "<export>" apps/ packages/ --files-with-matches`. Print the top 5 in chat as a sanity check.
5. **Check the parent AGENTS.md** — read `<module-path>/../AGENTS.md` and `<module-path>/../../AGENTS.md` (whichever exists). The new file must link to them, not duplicate them.
6. **Check related ADRs** — search `docs/adr/` for the module's name. List the most relevant ADR numbers in the output (e.g. `0042-beneficiary-portal-v2.md` for portal services).
7. **Write the AGENTS.md** following the project template:
   ```markdown
   # AGENTS.md — <directory purpose>

   ## Purpose
   <1–2 sentences: what this module does and why it exists>

   ## What lives here
   - `<file>` — <one-line role>
   - ...

   ## Entry points
   - <route / page / server action / worker job / scheduled task>

   ## Public API
   - `<func>(<args>) → <return>` — <one-line what it does>
   - ...

   ## Dependencies
   - <Prisma models, shared schemas, external services>

   ## Tests
   - <where they live, what they cover>

   ## Conventions
   - <project rules specific to this module>

   ## Related rules
   - `.claude/rules/<relevant>.md`

   ## Related skills
   - `.claude/skills/<relevant>/SKILL.md`

   ## Don't
   - <anti-patterns observed or enforced>

   ## Related ADRs
   - `docs/adr/<n>-<slug>.md` — <one-line summary>
   ```
8. **Cross-link from the parent** — if the parent `AGENTS.md` has a "What lives here" section, append the module with a one-liner. Do not rewrite the parent.

## Project Conventions

- **80–150 lines is the target.** Past 200, you're duplicating source code — link to it instead.
- **Always list the entry point.** If you can't name it in one line, the module probably has too many responsibilities — flag it.
- **Never duplicate code.** "Calls `prisma.beneficiary.findUnique` with these args" is a code snippet; "looks up a beneficiary by id" is documentation. Pick the latter.
- **The `Don't` section is mandatory** — even if it's just one bullet. Every module has at least one "don't."
- **Refreshing vs creating** — if an `AGENTS.md` exists, diff it against the current file list. Update line-by-line; don't rewrite from scratch unless 50%+ of the file is stale.
- **No emoji** unless the rest of the project's `AGENTS.md` files already use them.

## Anti-Patterns

- ❌ Writing an `AGENTS.md` without reading the actual files — produces confident-but-wrong docs.
- ❌ Copy-pasting the module's exports into the AGENTS.md — link to the source instead.
- ❌ Skipping the consumers step — the cross-links are the whole point.
- ❌ Writing the new file and not telling the user — print a one-line summary in chat.

## Reference

- Project template: see `apps/web/src/server/services/beneficiaries/AGENTS.md` (if it exists) or any well-documented module
- New-module counterpart: `.claude/skills/new-module-agents-md/SKILL.md`
- New-AGENTS.md template: `.claude/skills/new-agents-md/SKILL.md`
