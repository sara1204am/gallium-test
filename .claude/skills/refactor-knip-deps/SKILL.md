---
name: refactor-knip-deps
description: Remove dead dependencies reported by `knip` (the project ships `knip.json` at the root and a `pnpm knip` script). Project-specific because it knows the monorepo layout (`apps/web`, `apps/worker`, `packages/shared`), the false-positive patterns (casbin adapters, dynamic imports in the PWA service worker), and the verification chain (`typecheck && lint && test`). Use during routine dependency hygiene or before a major upgrade.
---

# Refactor Knip Deps

Sweep the workspace for unused dependencies flagged by Knip and remove them safely. Conservative: when Knip is uncertain, leave the dep — a redundant import costs less than a missing one at 3 am.

## When to Use

- Scheduled hygiene: "knip reports 8 unused deps, clean them up."
- Before a major dependency upgrade (smaller surface = smaller blast radius).
- After deleting a feature module (the deps it imported often stay behind).

## Inputs

- Knip report from `pnpm knip --no-progress` (or `--reporter json` for machine-readable).
- The list of workspace package.jsons (`apps/web/package.json`, `apps/worker/package.json`, `packages/shared/package.json`, plus any future workspace).

## Output

- One or more `package.json` files with dead deps removed.
- Updated `pnpm-lock.yaml` from a fresh `pnpm install`.
- A `chore(deps): remove unused <list>` commit.

## Workflow

1. **Run Knip with a deterministic reporter**:
   ```bash
   pnpm knip --no-progress --reporter json > tmp/knip.json
   ```
   If `knip.json` config has changed, commit it first — it may explain new findings.
2. **Triage findings into three buckets**:
   - **Definitely dead** — file path + dep name both appear in Knip's evidence. Safe to remove.
   - **Probably dead** — dep appears in `package.json` only, no evidence. Verify with `rg -l "<dep>" apps/ packages/` — if 0 hits, remove.
   - **Probably false positive** — dep used via dynamic import (`import()` with a variable), referenced by a codegen template (`_templates/`), or loaded by the PWA service worker. Skip and note in the PR.
3. **For each confirmed dead dep**:
   - Identify which workspace owns it (grep the lockfile or `pnpm why <dep>`).
   - Remove from that `package.json#dependencies` (or `devDependencies`).
   - Run `pnpm install` to rewrite `pnpm-lock.yaml`. Never hand-edit the lockfile.
4. **Verify the full chain**:
   ```bash
   pnpm -w typecheck && pnpm -w lint && pnpm -w test
   ```
   If anything fails, the dep was load-bearing somewhere Knip couldn't see — `pnpm add` it back, note the false positive in the PR, move on.
5. **Cold-boot the dev server once** (`pnpm --filter @ga10/web dev` + `pnpm --filter @ga10/worker dev`). Knip can't see runtime deps resolved by Webpack/turbo — this catches `getBabelOptions`-style imports.
6. **Commit** — `chore(deps): remove unused <comma-separated names>`. Reference the Knip report path in the body for reviewers.

## Project Conventions

- **Never remove a dep the dev server needs at runtime** — `.next/`, `dist/`, and the worker's bundled output reference deps Knip can't trace. Restart both processes in step 5 to surface these.
- **Cross-workspace check** — a dep used by `apps/web` may also be re-exported by `packages/shared`. Before removing from the consumer, `rg "<dep>" packages/shared/src/` to make sure nothing re-exports it.
- **Plugin systems are false-positive magnets** — anything that takes a string and `require()`s it (`require(pluginName)`, `import(pluginPath)`) will look unused. When in doubt, keep.
- **One commit per sweep** — don't mix dep removals with feature work; bisect needs a clean signal.
- **Skip `@ga10/*` workspace deps** — Knip sometimes flags the workspace protocol (`workspace:*`); those are intentional.

## Anti-Patterns

- ❌ Removing a dep because Knip says so without `rg` verification.
- ❌ Hand-editing `pnpm-lock.yaml` to "save time."
- ❌ Removing `devDependencies` without re-running tests — many devDeps are only loaded by Vitest config.
- ❌ Bundling knip-removal with a feature PR.

## Reference

- Knip config: `knip.json` (root)
- Workspace layout: `AGENTS.md` (root) — "Topology"
- Lockfile policy: `package.json` → `packageManager: "pnpm@…"`
