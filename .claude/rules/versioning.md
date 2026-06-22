---
paths:
  - "version.txt"
  - "scripts/bump-version.mjs"
  - "apps/web/scripts/generate-version.ts"
  - "apps/web/src/lib/version.generated.ts"
  - "apps/web/src/app/api/version/route.ts"
  - "apps/web/src/lib/api/version.ts"
  - ".github/workflows/deploy.yml"
---

# Versioning Rules

## Source of truth

- Root `version.txt` (strict semver `MAJOR.MINOR.PATCH`) is canonical.
  `package.json#version` mirrors it. `apps/web/src/lib/version.generated.ts` is
  **auto-generated** in `prebuild` from `version.txt` and committed (so the
  TypeScript CI job, which doesn't run prebuild, resolves the import).
- **Never edit `version.txt`, `package.json#version`, or `version.generated.ts`
  by hand.** Patch auto-bumps on merge to `master`; for minor/major run
  `pnpm release:{minor|major}` (local).
- **Manual `release:{minor|major}` caveat:** a commit that pushes ONLY
  `version.txt` + `package.json` to `master` matches `paths-ignore` and is
  skipped by `deploy.yml` — that bump won't deploy on its own. It deploys with
  the next code push to `master` (the assumed follow-up flow). Push a
  minor/major bump together with code, or expect it to ride the next deploy.

## CI auto-bump (`deploy.yml`)

- Runs on push to `master`. Two steps: **write** (`node scripts/bump-version.mjs
  patch`) BEFORE the build so `next build` bakes the new version into
  `/api/version`; **commit+push** AFTER a successful build so the version only
  lands on master when the build passed.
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

## `/api/version`

- Public (unauthenticated, like `/api/health`), `export const dynamic =
  'force-static'`, returns `{ version }` from the baked constant. No fs at runtime.

## Out of scope (revisit when `master` becomes protected)

- PR-based bump, bot PAT / GitHub App token, release-please, git-describe tags.
  Direct push to master stops working under branch protection → switch to a
  PR-based bump then.
