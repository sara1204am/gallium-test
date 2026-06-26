# Release tags `vX.Y.Z` + automatic CHANGELOG on deploy

**Date:** 2026-06-25 · **Rev:** v6 (v5 + first-release `0.1.0` guard, CHANGELOG = product overview, feature→dev squash + dev→master merge — D19) · **Impl status:** Phases 1-5 + CHANGELOG.md (overview `## [0.1.0]`) implemented and verified; only the merge to master is pending
**Suggested branch:** `feat/release-tags-changelog` (tested on `test/release-dryrun`)
**Status:** IMPLEMENTED (uncommitted) — Phases 1-5 + Phase 0 ready; merge pending
**Scope:** Extend the current versioning so that, on every push to `master`, in
addition to the version bump it **creates and pushes a `vX.Y.Z` tag** (atomic with
the branch) and **generates/updates `CHANGELOG.md`** from the commits. The
**GitHub Release** is published by a separate workflow triggered by the tag.
Everything **automatic in CI**, no manual steps and no prior tag seeding.

---

## Guiding principle: automatic, derived from what CI already does

The extension **adds no manual action**. Everything derives from two sources that
already exist:

1. **The version text to ship = `version.txt`.** The tag and the changelog section
   are named `v$(cat version.txt)`, the same way the current commit already does
   `chore(release): v$(cat version.txt)`. No hardcoding, no prompting for a number.
2. **The commits since the last release.** The changelog is built from the range
   `<last v* tag>..HEAD`. The "last tag" is created by the deploy itself on the
   previous run → the system feeds itself.

---

## Current state (the base this builds on)

`deploy.yml`, push to `master`:

1. **Bump (write)** → `node scripts/bump-version.mjs patch` writes `version.txt`
   + `package.json#version` (no commit yet).
2. Build → `prebuild` regenerates `version.generated.ts` from `version.txt` → baked
   into `/api/version`.
3. **Commit & push (only if the build passed)** → `git add version.txt package.json
   apps/web/src/lib/version.generated.ts`; if staged → `commit
   "chore(release): v$(cat version.txt) [skip ci]"` + `git push origin HEAD:master`.

Facts that constrain the design:

- Current `version.txt` = **0.1.0** (the first version to publish). `package.json`
  and `version.generated.ts` aligned at 0.1.0. The **first-release guard** (D18)
  makes the first deploy adopt 0.1.0 without bumping; then normal patch
  (0.1.1, 0.1.2…). The v5 approach (start at 0.0.0 + minor bump) is **discarded** in
  favor of the guard.
- **No `v*` tags exist** (only `backup/...` and `databrowser-phase0-complete`).
- Real integration flow (D19): **feature→`dev` PRs squash** (the `dev` commit is the
  PR title) and **dev→master merges** (per-feature commits preserved on master) +
  some direct pushes.
- `[skip ci]` is the primary anti-loop guard; `paths-ignore` is the secondary belt
  and must list every file the release commit touches.
- `permissions: contents: write` is already set → covers pushing tags.
- `concurrency` with `cancel-in-progress: true` avoids master-push collisions.
- `bump-version.mjs` is pure Node, no deps, with tests — the changelog generator
  follows that pattern.
- Remote repo: `TutatorDev/gallium-10` (for the compare-links).

---

## Design decisions (from the review)

- **D1 — Commit discipline (Obs 1):** **PR title** lint via
  `amannn/action-semantic-pull-request` (lightweight, fits squash-merge; doesn't
  get in the way of direct pushes). Preventive, doesn't block the changelog.
- **D2 — Safety net (Obs 1):** commits that do NOT match `type(scope): subject` go
  to a visible **"Other changes"** section (not hidden in Chores) and the script
  emits `⚠ N non-conventional commits` to stderr.
- **D3 — First run (Obs 2):** with no `v*` tag and no `CHANGELOG_BASELINE` → it does
  NOT dump the whole history; a minimal **"Initial automated release"** entry is
  emitted. Optionally `CHANGELOG_BASELINE=<ref>` bounds the initial range.
- **D4 — Two relevance levels (Obs 5):** always visible `feat`/`fix`/`perf`
  (+ `⚠ BREAKING`); folded under `<details>Internal changes</details>`:
  `refactor`/`docs`/`test`/`chore`/`ci`/`build`/`style`.
- **D5 — Discrete steps, not jobs (Obs 3):** keep the write-before-build /
  commit-after-build coupling (the version is baked in the build), but split the
  post-build block into named steps for diagnosis.
- **D6 — Atomic push (Obs 7):** branch + tag in one operation `git push --atomic`
  → either both refs land or neither.
- **D7 — Decoupled Release (Obs 4):** the GitHub Release is created in `release.yml`
  (`on: push: tags: ['v*']`), not in the deploy.
- **D8 — Compare-links (Obs 8):** `compare/vPrev...vNew` references at the foot of
  the CHANGELOG.

---

## Hardening decisions v3 (from the 2nd review, 7 observations)

- **D9 — `--atomic` guard (Obs 1):** `git push --atomic` to a single remote IS
  atomic on GitHub's side (the "branch landed, tag didn't" state doesn't exist in a
  normal push). The real risk is the **silent fallback** when the runner ships
  `git <2.18` or a proxy drops the flag. Mitigation: (a) **assert git version
  ≥ 2.18** before the push (logs `git --version`); (b) the push runs with
  `|| { echo "::error::Atomic push failed…"; exit 1; }` → a broken push never stays
  green. Missing-tag recovery (Phase 2.4) still covers the "previous run died
  between commit and tag" case.
- **D10 — Race-free tag recovery (Obs 2):** `cancel-in-progress: true` already
  closes most of the window, but `git tag` is made tolerant:
  `git tag -a "v$VER" -m … 2>/dev/null || echo "::notice::Tag v$VER already exists, reusing."`
  → two overlapping runs don't break the step with a confusing error.
- **D11 — Warn on section replace (Obs 3):** `--write` is already idempotent
  (replaces the existing `[<version>]` section). Added: when it **replaces** (not
  when it creates) it emits to stderr `⚠ Section [<version>] already existed —
  overwriting (manual edits lost)`. Protects manual edits in a mostly-autogenerated
  CHANGELOG without blocking the re-run.
- **D12 — Non-empty Release notes (Obs 4):** in `release.yml`,
  `NOTES=$(node …--stdout)`; if `[ -z "$NOTES" ]` → `::error::` + `exit 1` BEFORE
  `gh release create`. A parsing bug never publishes a Release with blank notes and
  no signal in the workflow.
- **D13 — Precise `[skip ci]` filter (Obs 5):** the parser does **not** drop any
  subject with `[skip ci]`; it drops only the `chore(release):` pattern (the only
  one that carries that marker). So a legit PR with `[skip ci]` in the title doesn't
  disappear from the changelog.
- **D14 — Verify by parsing, not grep (Obs 6):** the `Verify release consistency`
  step does NOT `grep` over `version.generated.ts` (fragile against format/quote
  changes). It extracts the real `APP_VERSION` value via regex and compares by
  **strict equality** with `version.txt` (an `includes(v)` would be a substring and
  could false-positive, e.g. `0.1.6` ⊂ `10.1.6`). Same criterion for
  `package.json#version`.
- **D15 — Visible degradation + documented baseline (Obs 7):** (a) the "Initial
  automated release" / `CHANGELOG_BASELINE` mode is also emitted with `::notice::`
  so it shows in the job **summary**, not just raw logs; (b) `CHANGELOG_BASELINE` is
  documented in `deploy.yml` as a **one-time optional var** (exported inline in the
  step the first run; not a secret or permanent repo var).

---

## Initial-CHANGELOG + guard decisions (3rd/4th review)

- **D16 — Initial CHANGELOG = product overview (Phase 0):** the FIRST version is NOT
  derived from commits/branches/PRs. It is a hand-curated `CHANGELOG.md` (English,
  *Keep a Changelog*) describing ALL the system capabilities grouped by capability,
  like a product snapshot. It is cross-checked against `nav-config.ts` so no shipped
  area is omitted (not a 1:1 menu dump: sub-views collapse into a single bullet). It
  reads as "Initial release" — **no "Bug Fixes"** and no feat/fix split. That
  curated presentation is **first-time only**; from 0.1.1 onward the changelog is
  auto-generated from commits.
- **D17 — `--stdout` with CHANGELOG-section fallback:** when the `v0.1.0` tag is
  pushed, `release.yml` runs `generate-changelog 0.1.0 --stdout`. At that moment the
  git range is empty (the tag IS the latest version) → the D12 guard (empty notes →
  `exit 1`) would fail. Fix: when the range is empty/initial **and** `CHANGELOG.md`
  already has the `## [<version>]` section, `--stdout` **emits that existing
  section** instead of regenerating. So the v0.1.0 Release publishes the committed
  overview; applies to any tag (idempotent with D11).
- **D18 — First-release guard in `deploy.yml`:** so the first deploy ships exactly
  `v0.1.0` with the overview (no manual tag, no minor bump), the `Bump version` and
  `Generate changelog` steps check `git tag --list 'v*'`:
  - **no `v*` tag (first time):** does NOT bump and does NOT regenerate the
    changelog — adopts `version.txt` (= 0.1.0) as-is and uses the committed
    `CHANGELOG.md` verbatim; the `Tag & push` step cuts `v0.1.0`.
  - **`v*` tag present (rest):** patch bump + normal `generate-changelog --write`.
  The merge to master does build + prod deploy + tag v0.1.0 in one step; from there,
  100% automatic. This **replaces** the v5 approach (start 0.0.0 + minor bump +
  baseline tag `v0.0.0`); `verify` + the D17 fallback cover the rest.
  - **⚠️ Do NOT tag `v0.1.0` by hand.** The guard keys on "no `v*` tag exists". If
    you pre-tag, the first deploy takes the **automatic** path (bump → 0.1.1) and
    skips 0.1.0. The `CHANGELOG.md` is committed (via the PR) but the **tag is
    created by the deploy itself**. And because the first run never calls
    `generate-changelog`, "Initial automated release" is **never** emitted: the
    `v0.0.0..HEAD` range is never even evaluated. The "you must push the tag
    manually" misconception applied to the v5 baseline approach, not the guard.
- **D19 — Branch model: feature → dev = SQUASH, dev → master = MERGE:** feature→dev
  by **squash** → each feature becomes **1 conventional commit** on dev (its PR
  title; `pr-title-lint` enforces it). dev→master by **merge** → those per-feature
  commits are **preserved on master**, so the changelog is **detailed**
  (Features/Bug Fixes/Internal…), one line per feature. The generator runs on master
  with `--no-merges`, so the dev→master merge commit is skipped.
  - **Where the lint runs:** on PRs targeting **`dev`** (the feature→dev squash
    titles are the conventional commits that reach the changelog). dev→master merge
    PR titles do NOT need to be conventional (the merge commit is skipped).
  - **Why not squash dev→master:** that would collapse every release to **1
    changelog line** (the dev→master PR title) and waste the categorized format.
    Merge keeps the per-feature detail. (Trade-off: master carries the per-feature
    commits instead of one squash per release.)

---

## Phase 0 — Initial CHANGELOG (product overview, one-time)

The only manual step, part of the PR that introduces all of this. **It does NOT use
`git log`** — it's a snapshot of the functionality, not a commit dump.

1. **Survey the functionality** from the UX source of truth: `nav-config.ts`
   (categories + menu/submenu items) + the `(dashboard)/*` and `(portal)/*` routes.
2. **Write `CHANGELOG.md`** with `## [0.1.0] — <date>` as **Initial release**: all
   product areas grouped by capability, in English, *Keep a Changelog*, **no "Bug
   Fixes"**. Cross-check 1:1 against the menu so no area is omitted; sub-views
   collapse into a single bullet; omit anything not shipped.
3. **Align versions to `0.1.0`:** `version.txt`, `package.json#version` and
   `version.generated.ts` (regenerate via prebuild). `verify-release` validates it.
4. **Goes in the PR** alongside the rest of the code. **No manual tag needed:** the
   guard (D18) makes the first deploy to master adopt 0.1.0 without bumping and cut
   `v0.1.0` with this `CHANGELOG.md`; the tag triggers `release.yml` → Release
   v0.1.0 with the overview (D17). From 0.1.1 onward, fully automatic from commits.

> **Done and verified:** `CHANGELOG.md` written (18 areas, **cross-checked against
> `nav-config.ts`** — Centers/Services/Activities/Pathways/Doc-Types/Donation-Items
> + Bug Reports + AI Usage, which the 1st pass had missed, were added); versions
> aligned at 0.1.0; `verify-release: OK`.

## How to test it without touching `dev`/`master`

⚠️ **`deploy.yml` CANNOT be run on a test branch** — it does SCP/SSH and **deploys
to production**. Running it on a test branch would deploy to prod. The release
sequence (changelog → verify → commit → atomic tag) is tested like this:

1. **Hermetic local rehearsal (`scripts/release-rehearsal.mjs`, zero risk):** it
   creates a disposable *bare* `origin` + a clone, seeds the real scripts, and runs
   BOTH deploy paths:
   - **Phase 1 (first-release guard):** no `v*` tag → adopts 0.1.0 without bumping,
     uses the committed `CHANGELOG.md` (overview, no Bug Fixes), tags `v0.1.0`.
   - **Phase 2 (automatic):** patch bump 0.1.0→0.1.1, `generate-changelog --write`
     from commits (Features/Bug Fixes/Other/Internal), `verify`, commit, tag
     `v0.1.1`, atomic push.
   It checks branch+tag on the local origin, the 0.1.0 overview intact, the 0.1.1
   section categorized, the `v0.1.0...v0.1.1` compare-link, and per-tag `--stdout`
   (D17). It touches neither GitHub nor the host. **Already run: 19/19 asserts
   green.**
2. **(Optional) `release-dryrun.yml` on a test branch:** a disposable workflow that
   runs the test suite + the hermetic rehearsal in the real CI environment (git
   version, `fetch-depth`, node setup), **with no build/SCP/deploy and without
   pushing `v*` tags** to the repo (the rehearsal uses its own origin). Runs only if
   the branch is pushed. Delete before the final merge. NEVER reuse `deploy.yml`.

---

## Phase 1 — Changelog generator (pure Node, testable)

**New:** `scripts/generate-changelog.mjs`

- Signature: `node scripts/generate-changelog.mjs <version> [--write | --stdout]`.
  `<version>` is passed from `$(cat version.txt)` in CI.
- **Exported pure function** `buildChangelogSection(commits, version, dateISO, { repo, prevTag })`
  separated from I/O (git + FS), like `bumpSemver`. Unit-testable without git or FS.
- **Commit range (D3):**
  - `git tag --list 'v*' --sort=-v:refname` → first = `lastTag`.
  - `lastTag` present → `lastTag..HEAD`.
  - No `lastTag` but `CHANGELOG_BASELINE` set → `BASELINE..HEAD`.
  - Neither → **"Initial automated release"** entry (does not walk the whole
    history). Logs the mode used to stderr **and emits `::notice::`** so it shows in
    the job summary (D15).
- **Parser** `type(scope): subject`. Recognized types: `feat`, `fix`, `perf`,
  `refactor`, `docs`, `test`, `chore`, `ci`, `build`, `style`.
- **Classification (D4):**
  - **Visible:** Features (`feat`), Bug Fixes (`fix`), Performance (`perf`),
    `⚠ BREAKING CHANGES` (from `!` or footer `BREAKING CHANGE:`).
  - **`<details>` Internal changes:** Refactors, Documentation, Tests, Chores
    (`chore`/`ci`/`build`/`style` grouped).
  - **Other changes (D2):** anything not matching the conventional pattern.
- **Filters (D13):** merges (`--no-merges`) and `chore(release)`. It does **not**
  filter by generic `[skip ci]` — only the `chore(release):` pattern (the only one
  that carries it), so as not to drop legit PRs that include `[skip ci]` in the
  title.
- **Output:**
  - `--write`: prepend the section under the `CHANGELOG.md` header (*Keep a
    Changelog*) + update/add the compare-link at the foot (D8). **Idempotent:** if a
    `[<version>]` section already exists, it replaces it (no duplication on re-runs)
    **and emits to stderr `⚠ overwriting existing section`** (D11) to warn about
    potentially-lost manual edits.
  - `--stdout`: prints only the section (Release body + tests).
    **Fallback (D17):** if the git range is empty/initial **and** `CHANGELOG.md`
    already has a `## [<version>]` section, it prints that existing section instead
    of regenerating — so the `v0.1.0` tag publishes the committed overview.
- **Compare-link (D8):**
  `[X.Y.Z]: https://github.com/TutatorDev/gallium-10/compare/vPrev...vX.Y.Z`; on the
  first version (no `prevTag`) → `releases/tag/vX.Y.Z`.
- Date: `new Date().toISOString().slice(0,10)` (CI Node script, not a Workflow).

**New:** `scripts/generate-changelog.test.mjs` (`node --test`)
- Parsing type/scope/subject; visible vs internal vs other classification; filtering
  of merges/`chore(release)`; BREAKING detection; idempotent replacement of an
  existing section; "Initial release" mode with no tag; compare-link format
  (compare vs releases/tag).
- **D13:** a non-release commit with `[skip ci]` in the subject **does** appear in
  the changelog (only `chore(release):` is filtered).
- **D11:** replacing an existing section emits the stderr warning; creating it for
  the first time does not.

**`package.json` scripts:**
- `"changelog": "node scripts/generate-changelog.mjs"`.
- `"changelog:test": "node --test scripts/generate-changelog.test.mjs"` (added to
  the version test suite).

---

## Phase 2 — `deploy.yml`: discrete steps (D5) up to the tag

The single *"Commit & push version bump"* step is replaced by a sequence of named
steps, all `if: github.ref == 'refs/heads/master'` and only after a successful
build. The `Bump version` and `Generate changelog` steps carry the first-release
guard (D18): with no `v*` tag they skip the bump / skip regeneration.

1. **`Generate changelog`** — `VER="$(cat version.txt)"`;
   `node scripts/generate-changelog.mjs "$VER" --write` (skipped on the first
   release; the committed CHANGELOG.md is used verbatim).
2. **`Verify release consistency`** (Obs 6, D14) — pre-tag assert **by parsing, not
   grep**:
   - A short Node script reads `version.txt`, extracts `version` from `package.json`
     and `APP_VERSION` from `version.generated.ts` via regex
     (`/APP_VERSION\s*=\s*['"]([^'"]+)['"]/`) → compares the three by **strict
     equality** (not `includes`, which would false-positive like `0.1.6` ⊂ `10.1.6`).
   - `CHANGELOG.md` contains a `## [<VER>]` section.
   - Fails the job if anything is off (avoids inconsistent tags, which are
     permanent).
3. **`Commit release`** — `git add version.txt package.json
   apps/web/src/lib/version.generated.ts CHANGELOG.md`; if
   `git diff --cached --quiet` → "No version change" (no commit, keeps the
   anti-`|| echo` pattern); if staged →
   `git commit -m "chore(release): v$VER [skip ci]"`.
4. **`Tag & push (atomic)`** (D6, D9, D10, Obs 7) —
   - **Git guard (D9):** log `git --version` and abort if `<2.18` (no real
     `--atomic` support → avoids the silent fallback to a non-atomic push).
   - Recovery: if the `chore(release)` commit is already on `HEAD` but the tag is
     missing (a previous run that failed between commit and tag), recreate the tag
     on `HEAD` before pushing.
   - Race-tolerant creation (D10):
     `git rev-parse -q --verify "refs/tags/v$VER" || git tag -a "v$VER" -m "Release v$VER" 2>/dev/null || echo "::notice::Tag v$VER already exists, reusing."`.
   - Hard-fail push (D9):
     `git push --atomic origin HEAD:master "refs/tags/v$VER" || { echo "::error::Atomic push failed; branch/tag may be inconsistent."; exit 1; }`
     → branch+tag in a single operation; either both land or neither, and a broken
     push never stays green.

The tag push **does not re-trigger** `deploy.yml` (`on: push: branches` filter); it
does trigger `release.yml` (Phase 3).

`deploy.yml` `paths-ignore`: **add `CHANGELOG.md`** (the release commit touches it;
secondary belt).

Also required: **`fetch-depth: 0` on Checkout** — the generator reads `git tag
--list` + `git log <lastTag>..HEAD`. The default shallow clone (depth 1, no tags)
would make every run fall back to "Initial release".

**`CHANGELOG_BASELINE` (D15):** a **one-time optional var**, not a secret or
permanent repo var. To bound the range of the first run it's exported inline in the
`Generate changelog` step that one time (e.g.
`CHANGELOG_BASELINE=<ref> node scripts/generate-changelog.mjs "$VER" --write`) and
removed afterward. A comment in the `yml` makes it explicit.

---

## Phase 3 — `release.yml`: publish the GitHub Release (D7, Obs 4)

**New:** `.github/workflows/release.yml`

```yaml
on:
  push:
    tags: ['v*']
permissions:
  contents: write
```

- Checkout the tag (`fetch-depth: 0`) → `VER="${GITHUB_REF_NAME#v}"`.
- `node scripts/generate-changelog.mjs "$VER" --stdout > release-notes.md` → Release
  body. **Empty-notes guard (D12):** if the file is empty/whitespace-only →
  `echo "::error::Changelog generation produced empty output"; exit 1` BEFORE
  creating the Release (a parsing bug won't publish blank notes without a signal).
- Create the Release: `gh release create "$GITHUB_REF_NAME" --title
  "$GITHUB_REF_NAME" --notes-file release-notes.md` (gh is preinstalled on
  ubuntu-latest).
- **Resilience:** this workflow is independent of the deploy. If GitHub Releases
  fails (permissions/availability), the deploy is already green and the code
  deployed; just re-push the tag to retry the Release alone.

---

## Phase 4 — PR discipline (D1, Obs 1)

**New:** `.github/workflows/pr-title-lint.yml`

```yaml
on:
  pull_request:
    types: [opened, edited, synchronize, reopened]
```

- `amannn/action-semantic-pull-request` validates the PR title is
  `type(scope): subject` (type list = the parser's). The feature→`dev` merge is a
  squash, so the PR title becomes the `dev` commit subject (reaching master via the
  dev→master merge — D19) → guarantees correct changelog categorization at the source.
  Runs on the self-hosted runner (GitHub-hosted minutes are billing-gated on this repo).
- Does not block direct pushes (not PRs); for those, the "Other changes"
  safety net (D2) makes them visible anyway.

---

## Phase 5 — Guardrails and documentation

- **`.claude/rules/versioning.md`:**
  - Move changelog/tags from "Out of scope" to an active section.
  - Document: tag = `v` + `version.txt`; tag points at the release commit; **atomic**
    branch+tag push; recovery if the tag is missing; range with `lastTag` /
    `CHANGELOG_BASELINE` / "Initial release"; the first-release guard (D18); the
    branch model (D19); `CHANGELOG.md` in `paths-ignore`; decoupled `release.yml`;
    two-level relevance policy; `fetch-depth: 0` requirement.
  - Add `scripts/generate-changelog.mjs`, `scripts/verify-release.mjs`,
    `CHANGELOG.md`, `.github/workflows/release.yml`,
    `.github/workflows/pr-title-lint.yml` to the front-matter `paths:`.
- **Skill `versioning-platform/SKILL.md`:** update the components table +
  "Common tasks"; remove "Add a changelog / tags: out of scope".

---

## Files touched (summary)

| File | Change |
|---|---|
| `scripts/generate-changelog.mjs` | **new** — pure-Node generator (incl. `--stdout`→existing-section fallback, D17) |
| `scripts/generate-changelog.test.mjs` | **new** — `node --test` tests |
| `scripts/verify-release.mjs` | **new** — pre-tag consistency gate (D14) |
| `scripts/verify-release.test.mjs` | **new** — `node --test` tests |
| `scripts/release-rehearsal.mjs` | **new** — hermetic end-to-end rehearsal (`pnpm release:rehearsal`) |
| `CHANGELOG.md` | **new** — initial product overview (`## [0.1.0]`, Phase 0), then maintained by the script |
| `package.json` | scripts `changelog` + `changelog:test` + `release:rehearsal`; `version:test` extended |
| `version.txt` / `package.json#version` / `version.generated.ts` | aligned at `0.1.0` |
| `.github/workflows/deploy.yml` | post-build block as discrete steps + first-release guard (D18) + `fetch-depth: 0` + `CHANGELOG.md` in `paths-ignore` |
| `.github/workflows/release.yml` | **new** — Release `on: push: tags` |
| `.github/workflows/pr-title-lint.yml` | **new** — PR title lint |
| `.claude/rules/versioning.md` | updated guardrails |
| `.claude/skills/versioning-platform/SKILL.md` | updated doc |

---

## Review traceability (8 observations)

| Obs | Resolution |
|---|---|
| 1 — commit discipline | D1 (PR title lint) + D2 ("Other changes" bucket + warning) |
| 2 — giant first run | D3 ("Initial release" + optional `CHANGELOG_BASELINE`) |
| 3 — step with too many responsibilities | D5 (discrete steps, without breaking the build coupling) |
| 4 — decouple the Release | D7 (`release.yml` with `on: push: tags`) |
| 5 — noise for the user | D4 (visible feat/fix/perf + internal `<details>`) |
| 6 — pre-tag validation | `Verify release consistency` step (Phase 2.2) |
| 7 — partial failure | D6 (`git push --atomic`) + missing-tag recovery |
| 8 — compare-links | D8 (`compare/vPrev...vNew` link at the foot) |

### 2nd review (hardening v3)

| Obs | Resolution |
|---|---|
| 1 — atomic push fails silently | D9 (git ≥2.18 guard + `\|\|` hard-fail; clarifies a single-remote push is atomic) |
| 2 — race in tag recovery | D10 (`git tag … 2>/dev/null \|\| ::notice:: reusing`) |
| 3 — `--write` overwrites manual edits | D11 (stderr warning when replacing a section) |
| 4 — empty `--stdout` → blank release | D12 (`[ -z "$NOTES" ]` guard before `gh release create`) |
| 5 — `[skip ci]` over-filters | D13 (filter only `chore(release):`, not generic `[skip ci]`) |
| 6 — fragile grep Verify | D14 (regex parse + strict equality, not substring) |
| 7 — silent degradation / baseline | D15 (`::notice::` in summary + `CHANGELOG_BASELINE` documented in the yml) |

### 3rd/4th review (initial CHANGELOG + first-release guard)

| Topic | Resolution |
|---|---|
| First CHANGELOG should NOT come from commits/branches/PRs but cover ALL the app's functionality | D16 + Phase 0 (hand-curated product overview as `## [0.1.0]`, cross-checked against `nav-config.ts`) |
| First version = 0.1.0 with that overview; then automatic | D18 (first-release guard: no `v*` tag → adopt 0.1.0, use committed CHANGELOG verbatim, cut `v0.1.0`); replaces the v5 baseline+minor approach |
| The first release shouldn't read as Bug Fixes | D16 (presented as "Initial release", no feat/fix split — first-time only) |
| Tag push triggers `release.yml` with empty notes (D12 → red) | D17 (`--stdout` falls back to the `## [<version>]` section when the git range is empty/initial) |
| Branch model + changelog granularity | D19 (feature→dev squash, dev→master merge → detailed per-feature changelog; lint on PRs targeting dev) |
| Test without touching dev/master | Hermetic rehearsal in a throwaway repo (deploy.yml NEVER on a test branch → it deploys to prod) |

---

## First run

**Recommended path (Phase 0 + first-release guard):** the curated overview
`CHANGELOG.md` and `version.txt = 0.1.0` ship in the PR. On the merge to master the
guard (D18) sees no `v*` tag → adopts 0.1.0 without bumping, uses the committed
CHANGELOG verbatim, and cuts `v0.1.0`; `release.yml` publishes the Release from the
`## [0.1.0]` overview (D17). No manual tag, no minor bump. From 0.1.1 onward every
push to master is fully automatic. **Do not pre-tag `v0.1.0` by hand** (it would
send the first deploy down the auto path and skip 0.1.0).

**Fallback (no overview):** with no `v*` tag and no `CHANGELOG_BASELINE`, the first
auto-generated run emits a minimal **"Initial automated release"** entry (not the
whole history). To bound a concrete first range without authoring the overview,
export `CHANGELOG_BASELINE=<ref>` that one time — optional, doesn't constrain the
plan.

---

## Risks / mitigations

- **Re-run of a failed deploy:** `git rev-parse --verify || git tag` avoids aborting
  on an existing tag; `git diff --cached --quiet` avoids an empty commit; `--write`
  replaces the section (no duplication); missing-tag recovery in Phase 2.4.
- **Failure between commit and tag:** mitigated by the atomic push (D6); if it still
  ends up inconsistent, the next run recreates the tag on the release commit.
- **Release fails:** isolated in `release.yml`; doesn't affect the deploy; retryable.
- **`master` protected in the future:** a direct push (branch+tag) would stop
  working just like the current bump → migrate to bump/tag via PR (already noted in
  `versioning.md`). This plan doesn't introduce it.
- **No new generator dependencies** (no `conventional-changelog`, no
  `release-please`): consistent with the pure-Node pattern and the runner's offline
  builds.

---

## CHANGELOG format sample (illustrative — automated section from commits)

Illustrates the section format the generator produces from conventional commits
(Features/Bug Fixes visible, the rest folded), with the two-level policy (D4) and
the compare-link (D8). The first release (`## [0.1.0]`) is the hand-curated product
overview; this is what a later automated version looks like:

```markdown
## [0.1.1] — <date>

### Features
- **reports:** designer AI assistant drawer + canvas export/import refinement
- **insights:** Print/PDF on every report + clean printout

### Bug Fixes
- **roles:** use canonical super_admin literal in report-scope + AI write check
- **ui:** sticky-scroll validations table + fill-width outcomes chart

<details>
<summary>Internal changes</summary>

### Refactors
- **validations:** use shared g-db-table class for sticky-scroll table

### Documentation
- **components:** list NotFoundBackButton in the components AGENTS.md

### Tests
- **not-found:** cover NotFoundBackButton history-fallback branch

### Chores
- **deps:** remove knip-reported unused dependencies
</details>

[0.1.1]: https://github.com/TutatorDev/gallium-10/compare/v0.1.0...v0.1.1
```

On GitHub: the **`v0.1.1`** tag (pushed atomically with `master`) points at the
`chore(release): v0.1.1 [skip ci]` commit, and `release.yml` publishes the Release
with that same body.
