---
description: Understand and extend the platform versioning system (version.txt, auto-bump on merge to master, /api/version). Use when changing version semantics, the bump script, the CI bump step, or surfacing the version in the app.
---

# Versioning Platform

The platform version is a single semver in root `version.txt`, auto-bumped on
merge to `master`, mirrored to `package.json#version`, baked into the build, and
exposed at `GET /api/version`.

## Components

| File | Role |
|------|------|
| `version.txt` (root) | Source of truth (strict `MAJOR.MINOR.PATCH`). |
| `scripts/bump-version.mjs` | Pure-Node bump: validates semver, increments, writes `version.txt` + `package.json#version`. `node scripts/bump-version.mjs [patch\|minor\|major]`. |
| `package.json` scripts | `version:current`, `release:{patch,minor,major}` (local manual bumps). |
| `apps/web/scripts/generate-version.ts` | `prebuild` step: writes `version.generated.ts` from root `version.txt`. |
| `apps/web/src/lib/version.generated.ts` | Committed build constant `APP_VERSION`. |
| `apps/web/src/app/api/version/route.ts` | Public `force-static` `GET /api/version`. |
| `apps/web/src/lib/api/version.ts` | Client: `BUNDLE_VERSION` + `getServerVersion()`. |
| `.github/workflows/deploy.yml` | CI auto-bump (write before build, commit+push after). |
| `.claude/rules/versioning.md` | Globbed guardrails (anti-patterns, couplings). |

## How the auto-bump works (read `versioning.md` first)

1. Push to `master` → `deploy.yml` runs.
2. **Bump version (write)** before Setup pnpm → `bump-version.mjs patch` writes
   the new version (no commit yet).
3. Build runs → `prebuild` regenerates `version.generated.ts` → `/api/version`
   bakes the new version.
4. **Commit & push version bump** after the build → `commit ... [skip ci]` +
   `git push origin HEAD:master`. `[skip ci]` stops a re-trigger loop;
   the `concurrency` block (`cancel-in-progress: true`) cancels any older
   in-progress run, so two bump pushes can't collide with non-fast-forward.

## Common tasks

- **Cut a minor/major locally:** `pnpm release:minor` (or `major`), commit the
  resulting `version.txt` + `package.json`. The next master deploy patch-bumps on
  top.
- **Show the version in the UI:** import `APP_VERSION` from `@/lib/version.generated`
  (build constant, no network) or call `getServerVersion()` to compare the running
  server vs the loaded bundle (e.g. "new version available, reload").
- **Change the auto-bump to minor/none:** edit the `Bump version (write)` step in
  `deploy.yml` (argument to `bump-version.mjs`). Keep the write-before-build /
  commit-after-build split and `[skip ci]`.
- **Add a changelog / tags:** out of scope today (see `versioning.md`); revisit
  with branch protection (PR-based bump).

## Guardrails (enforced by `versioning.md`)

- Never hand-edit `version.txt` / `package.json#version` / `version.generated.ts`.
- Never `git commit ... || echo` in the bump step (masks failures).
- Keep the `concurrency` block in `deploy.yml` (the push depends on it).
- `version.generated.ts` is committed (CI typecheck has no prebuild).
