---
paths:
  - "version.txt"
  - "scripts/bump-version.mjs"
  - "apps/web/scripts/generate-version.ts"
  - "apps/web/src/lib/version.generated.ts"
  - "apps/web/src/app/api/version/route.ts"
  - "apps/web/src/lib/api/version.ts"
  - ".github/workflows/deploy.yml"
  - "scripts/generate-changelog.mjs"
  - "scripts/verify-release.mjs"
  - "CHANGELOG.md"
  - ".github/workflows/release.yml"
  - ".github/workflows/pr-title-lint.yml"
---

# Versioning Rules

## Source of truth

- Root `version.txt` (strict semver `MAJOR.MINOR.PATCH`) is canonical.
  `package.json#version` mirrors it. `apps/web/src/lib/version.generated.ts` is
  **auto-generated** in `prebuild` from `version.txt` and committed (so the
  TypeScript CI job, which doesn't run prebuild, resolves the import).
- `version.generated.ts` now emits THREE generator-owned exports (never
  hand-edited): `APP_VERSION` (asserted by `verify-release.mjs`), `BUILD_DATE`
  (ISO build timestamp), and `GIT_COMMIT` (short SHA, `'dev'` outside CI).
  `verify-release.mjs` still asserts ONLY `APP_VERSION` — its regex is unaffected
  by the extra exports.
- **Never edit `version.txt`, `package.json#version`, or `version.generated.ts`
  by hand.** Patch auto-bumps on merge to `master`; for minor/major run
  `pnpm release:{minor|major}` (local).
- **Manual `release:{minor|major}` caveat:** a commit that pushes ONLY
  `version.txt` + `package.json` to `master` matches `paths-ignore` and is
  skipped by `deploy.yml` — that bump won't deploy on its own. It deploys with
  the next code push to `master` (the assumed follow-up flow). Push a
  minor/major bump together with code, or expect it to ride the next deploy.

## CI auto-bump (`deploy.yml`)

- Runs on push to `master`. **write** (`node scripts/bump-version.mjs patch`)
  runs BEFORE the build so `next build` bakes the new version into `/api/version`;
  the release sequence runs AFTER a successful build so the version only lands on
  master when the build passed.
- **Post-build release sequence (discrete steps, in order):** Generate changelog
  (`--write`) → Verify release consistency (`verify-release.mjs`, fail-closed) →
  Commit release → Tag & push (atomic). See "Changelog & release tags" below.
- **`fetch-depth: 0` on Checkout is required** — the changelog generator reads
  `git tag --list` + `git log <lastTag>..HEAD`. The default shallow clone (depth
  1, no tags) makes every run fall back to "Initial release". Do not remove it.
- **`[skip ci]`** in the bump commit message is the PRIMARY loop guard (prevents
  the push from re-triggering the workflow). `paths-ignore: [version.txt,
  package.json, apps/web/src/lib/version.generated.ts]` is only a secondary belt —
  it alone is insufficient because the bump touches several files (it must list
  every path the bump commit writes, including the regenerated constant).
- **`concurrency` coupling:** the bump does `git push origin HEAD:master`. The
  `concurrency` block in `deploy.yml` (`cancel-in-progress: true`) cancels any
  older in-progress run on the same ref; without it, concurrent deploys collide
  with `non-fast-forward`. Do not remove/weaken it without reworking the push.
- Requires `permissions: contents: write` on the deploy job. No PAT (master is
  unprotected); push uses the default `GITHUB_TOKEN`.

## Anti-patterns (do NOT reintroduce)

- ❌ `git commit ... || echo "No version change"` — masks real commit/push
  failures as success. Detect "nothing staged" with `git diff --cached --quiet`
  and let a genuine failure break the job.
- ❌ Reading root `version.txt` via `fs` at request time / from `apps/web` CWD —
  use the prebuild-generated `version.generated.ts` constant instead.
- ❌ `::set-output` (deprecated 2022) — use `$GITHUB_OUTPUT` if a step output is
  ever needed (currently none).

## Changelog & release tags

- **Tag = `v` + `version.txt`.** The deploy creates `v$(cat version.txt)` pointing
  at the `chore(release)` commit, and pushes branch + tag in ONE `git push
  --atomic` (both refs land or neither). A git `< 2.18` guard fails the step
  rather than silently degrading to a non-atomic push.
- **Tag recovery / race tolerance:** the tag is (re)created on HEAD only if absent
  (`git rev-parse -q --verify || git tag … || ::notice:: reusing`), so a run that
  died between commit and tag, or a concurrent run, doesn't break the job.
- **Range (D3):** last `v*` tag → `<lastTag>..HEAD`; no tag but
  `CHANGELOG_BASELINE` set → `<BASELINE>..HEAD`; neither → minimal "Initial
  automated release" (does NOT walk all history). `CHANGELOG_BASELINE` is an
  OPTIONAL one-time var (export inline in the deploy step once), never a permanent
  secret/repo var.
- **`generate-changelog.mjs`:** Node-pure, no deps. `--write` prepends the
  `## [version]` section (idempotent — re-running replaces it and warns on
  stderr) + upserts the compare-link. `--stdout` prints the section; when the git
  range is empty/initial but a `## [version]` section already exists it emits that
  existing section (so a tag push surfaces the section the deploy already wrote —
  and the hand-authored overview for the first `v0.1.0` tag).
- **Two-level relevance:** `feat`/`fix`/`perf` + `⚠ BREAKING` always visible;
  `refactor`/`docs`/`test`/`chore`(+`ci`/`build`/`style`) fold under
  `<details>Internal changes</details>`; non-conventional commits land in a
  visible "Other changes" bucket (never hidden). Only `chore(release):` is
  filtered — a legit `[skip ci]` commit still appears.
- **`release.yml` is decoupled (D7):** `on: push: tags: ['v*']` publishes the
  GitHub Release from `--stdout`, with a hard guard on empty notes. If it fails,
  the deploy is already green — just re-push the tag to retry.
- **`pr-title-lint.yml`:** lints feature→`dev` PR titles as `type(scope): subject`
  (the squash makes the title the `dev` commit subject, which reaches master via the
  dev→master merge — D19); preventive, doesn't gate direct pushes. Runs on the
  self-hosted runner (GitHub-hosted minutes are billing-gated on this repo).
- **First-release guard (D18):** the very first release is `0.1.0` with a
  hand-authored `CHANGELOG.md` (product overview, not commit-derived). The `Bump
  version` and `Generate changelog` steps check `git tag --list 'v*'`: with NO
  `v*` tag they DON'T bump and DON'T regenerate — `version.txt` (0.1.0) and the
  committed `CHANGELOG.md` are used as-is, and `Tag & push` cuts `v0.1.0`. Every
  run after the first tag bumps patch + regenerates normally. **Do NOT pre-tag
  `v0.1.0` by hand** — the guard keys on "no `v*` tag", so a manual tag would send
  the first deploy down the auto path (bump → 0.1.1) and skip 0.1.0. Because the
  first run never calls `generate-changelog`, "Initial automated release" can't
  fire.
- **Branch model (D19):** feature → dev = **squash** (1 conventional commit per
  feature on dev; `pr-title-lint` gates these PRs — base `dev`); dev → master =
  **merge** (per-feature commits preserved on master → detailed changelog). The
  generator runs on master with `--no-merges` (the merge commit is skipped).
- **`CHANGELOG.md` is in `paths-ignore`** (the release commit touches it; loop
  guard belt). `verify-release.mjs` asserts version.txt == package.json#version ==
  `version.generated.ts` APP_VERSION (strict equality) + a `## [version]` section
  exists, BEFORE the permanent tag is cut.

## `/api/version`

- Public (unauthenticated, like `/api/health`), `export const dynamic =
  'force-static'`, returns `{ version }` from the baked constant. No fs at runtime.

## Out of scope (revisit when `master` becomes protected)

- PR-based bump, bot PAT / GitHub App token, release-please. Direct push to master
  (branch + tag) stops working under branch protection → switch to a PR-based bump
  + tag then.
