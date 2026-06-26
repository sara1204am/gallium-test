---
description: Understand and extend the platform versioning system (version.txt, auto-bump on merge to master, /api/version, CHANGELOG.md + vX.Y.Z tags + GitHub Releases). Use when changing version semantics, the bump/changelog scripts, the CI release steps, tags, or surfacing the version in the app.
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
| `scripts/generate-changelog.mjs` | Pure-Node changelog: parses conventional commits → `## [version]` section. `--write` (idempotent prepend) / `--stdout` (Release notes, with empty-range → existing-section fallback). |
| `scripts/verify-release.mjs` | Pre-tag gate: asserts version.txt == package.json == `APP_VERSION` + a `## [version]` section exists (strict equality). |
| `CHANGELOG.md` (root) | Keep-a-Changelog file; hand-authored `0.1.0` product overview (once, D18) then auto-updated from `0.1.1`. |
| `.github/workflows/deploy.yml` | CI: write-bump before build, then release sequence (changelog → verify → commit → atomic tag push) after. `fetch-depth: 0`. |
| `.github/workflows/release.yml` | `on: push: tags: ['v*']` → publishes the GitHub Release from `--stdout`. Decoupled from deploy. |
| `.github/workflows/pr-title-lint.yml` | Lints feature→`dev` PR titles as `type(scope): subject` (squash → `dev` commit; reaches master via the dev→master merge). Self-hosted runner. |
| `.claude/rules/versioning.md` | Globbed guardrails (anti-patterns, couplings). |

## How the auto-bump works (read `versioning.md` first)

1. Push to `master` → `deploy.yml` runs.
2. **Bump version (write)** before Setup pnpm → `bump-version.mjs patch` writes
   the new version (no commit yet).
3. Build runs → `prebuild` regenerates `version.generated.ts` → `/api/version`
   bakes the new version.
4. **Release sequence** after the build (discrete steps): Generate changelog
   (`--write`) → Verify release consistency (`verify-release.mjs`) → Commit release
   (`chore(release): vX.Y.Z [skip ci]`) → Tag & push (atomic): `git push --atomic
   origin HEAD:master vX.Y.Z`. `[skip ci]` stops a re-trigger loop; the
   `concurrency` block (`cancel-in-progress: true`) prevents non-fast-forward
   collisions.
5. The tag push triggers `release.yml`, which publishes the GitHub Release from
   `generate-changelog.mjs <ver> --stdout`.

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
- **Preview the next changelog locally:** `pnpm changelog <version> --stdout`
  (reads from the last `v*` tag; set `CHANGELOG_BASELINE=<ref>` to bound the range
  without a tag). `--write` updates `CHANGELOG.md` in place (idempotent).
- **First managed release is `0.1.0` (D18) — do NOT hand-tag.** The very first
  release ships a hand-authored `CHANGELOG.md` (a `## [0.1.0]` product overview,
  not commit-derived) with `version.txt` at `0.1.0`. The first master deploy sees
  **no `v*` tag**, so its guard skips the bump + changelog regeneration and cuts
  `v0.1.0` from the committed files as-is. **Never pre-tag `v0.1.0` (or seed a
  `## [0.1.6]` baseline tag) by hand** — the guard keys on "no `v*` tag", so a
  manual tag sends the first deploy down the auto path (bump → `0.1.1`) and skips
  `0.1.0`. From the second deploy on, the previous tag bounds every range. (This
  supersedes the earlier "seed a historical `v0.1.6` baseline" design.)
- **Adjust changelog categories / commit types:** edit the type tables in
  `generate-changelog.mjs` AND the `types:` list in `pr-title-lint.yml` together
  (they must mirror each other), then run `pnpm changelog:test`.

## Guardrails (enforced by `versioning.md`)

- Never hand-edit `version.txt` / `package.json#version` / `version.generated.ts`.
- Never `git commit ... || echo` in the bump step (masks failures).
- Keep the `concurrency` block in `deploy.yml` (the push depends on it).
- `version.generated.ts` is committed (CI typecheck has no prebuild).
- Keep `fetch-depth: 0` on the deploy/release Checkout (the changelog reads tags +
  full history; a shallow clone silently degrades to "Initial release").
- Tag = `v` + `version.txt`; branch + tag push must stay atomic (`git push
  --atomic`) so they never land half-applied.
- The `generate-changelog.mjs` type table and `pr-title-lint.yml` `types:` must
  mirror each other.
