---
name: document-module
description: Create or refresh the AGENTS.md for any directory — a module that lacks one, an existing one that has drifted from reality, or a dir that `new-module` / `new-composite-module` just scaffolded. Project-specific because it knows the AGENTS.md template the project uses (Purpose / What lives here / Conventions / Related rules / Related skills / Don't), the per-module placeholder template (`_templates/module-AGENTS.md.template`), the cross-linking convention (entry-point → consuming page → related ADR), and the 80–150 line target. Triggers on 'document this module', 'add an AGENTS.md for X', 'this dir has no AGENTS.md', 'the AGENTS.md is out of date', and right after scaffolding a new module.
---

# Document Module

Generate or refresh the `AGENTS.md` for a single directory. Read-only against source code — only writes one file. Cross-links the module to its consumers, related rules, and related ADRs.

## When to Use

- A teammate asks "where do I change X?" and the directory has no `AGENTS.md` — **create** one.
- A module was refactored and the existing `AGENTS.md` is out of date (entry point moved, new tests added, file renamed) — **refresh** it.
- Right after `new-module` / `new-composite-module` scaffolds a feature module directory — seed its `AGENTS.md` from the per-module template (see "Scaffold mode" below).
- Any new directory with nontrivial code (a new layer, service group, or module) that lacks an `AGENTS.md`.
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

### Scaffold mode (right after `new-module` / `new-composite-module`)

When a feature module under `apps/web/src/app/(dashboard)/<plural>/` was just scaffolded, start from the project's placeholder template instead of a blank file:

1. Copy `_templates/module-AGENTS.md.template` to `apps/web/src/app/(dashboard)/<plural>/AGENTS.md`.
2. Replace placeholders: `{{Name}}` (PascalCase), `{{name}}` (camelCase), `{{plural}}` (plural lowercase), `{{Tier}}` (1/2/3), `{{Roles}}` (comma-separated role list with default access).
3. Customise the "Scope" section with a real one-line description of the entity; edit any route/file/page section that diverges from the standard pattern.
4. Update the parent `apps/web/src/app/(dashboard)/AGENTS.md` index to include the module.
5. Run `pnpm orchestration:generate` so the module is registered in `orchestration-config.md`. If the auto-inferred tier is wrong, add an `orchestration:` YAML frontmatter block at the top of the new `AGENTS.md` and re-run. Verify with `pnpm orchestration:check` (exits 0) and confirm no `{{` placeholders remain.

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
- Per-module placeholder template: `_templates/module-AGENTS.md.template`
- Scaffolders that chain into this skill: `.claude/skills/new-module/SKILL.md`, `.claude/skills/new-composite-module/SKILL.md`
