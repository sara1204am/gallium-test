#!/usr/bin/env node
// Hermetic rehearsal of the deploy release flow — NO GitHub, NO dev/master.
//
//   node scripts/release-rehearsal.mjs
//
// Creates a throwaway bare "origin" + a working clone, seeds it with the REAL
// scripts (resolved relative to THIS file, so it runs identically on a dev box and
// in CI), and exercises BOTH release paths the deploy uses:
//
//   Phase 1 — FIRST release (first-time guard): no v* tag yet → adopt the committed
//     version.txt (0.1.0) WITHOUT bumping, use the committed CHANGELOG.md (the
//     curated product overview) verbatim, tag v0.1.0.
//   Phase 2 — AUTOMATIC release: a v* tag now exists → bump patch (0.1.0 → 0.1.1),
//     generate the section from commits, verify, commit, tag v0.1.1.
//
// The bare origin is disposable; the real repo / GitHub are never touched.
import { spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, copyFileSync, writeFileSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = join(dirname(fileURLToPath(import.meta.url)), '..');
const DATE = '2026-06-26';
let failures = 0;
const ok = (cond, msg) => { console.log(`${cond ? 'PASS' : 'FAIL'}  ${msg}`); if (!cond) failures++; };

function git(cwd, args, opts = {}) {
  const r = spawnSync('git', args, { cwd, encoding: 'utf8', ...opts });
  if (r.status !== 0 && !opts.allowFail) throw new Error(`git ${args.join(' ')}\n${r.stderr}`);
  return r;
}
const node = (cwd, args) => spawnSync(process.execPath, args, { cwd, encoding: 'utf8' });

const root = mkdtempSync(join(tmpdir(), 'rehearsal-'));
const ORIGIN = join(root, 'origin.git');
const WORK = join(root, 'work');

// Mirrors deploy.yml: a v* tag means automation has run before.
const hasVTag = () => git(WORK, ['tag', '--list', 'v*']).stdout.trim().length > 0;
const writeVersionFiles = (v) => {
  writeFileSync(join(WORK, 'version.txt'), `${v}\n`);
  writeFileSync(join(WORK, 'package.json'), `${JSON.stringify({ name: 'x', version: v, private: true }, null, 2)}\n`);
  writeFileSync(join(WORK, 'apps/web/src/lib/version.generated.ts'), `// AUTO-GENERATED\nexport const APP_VERSION = '${v}';\n`);
};

try {
  // ── origin (bare) + working clone ──────────────────────────────────────────
  mkdirSync(ORIGIN); git(ORIGIN, ['init', '--bare', '-b', 'master']);
  mkdirSync(WORK); git(WORK, ['init', '-b', 'master']);
  git(WORK, ['remote', 'add', 'origin', ORIGIN]);
  git(WORK, ['config', 'user.email', 'rehearsal@example.com']);
  git(WORK, ['config', 'user.name', 'Rehearsal']);
  mkdirSync(join(WORK, 'scripts'), { recursive: true });
  for (const s of ['bump-version.mjs', 'generate-changelog.mjs', 'verify-release.mjs']) {
    copyFileSync(join(REPO, 'scripts', s), join(WORK, 'scripts', s));
  }
  mkdirSync(join(WORK, 'apps/web/src/lib'), { recursive: true });

  // ═══ The release-PR lands on master: version.txt=0.1.0 + curated CHANGELOG ═══
  writeVersionFiles('0.1.0');
  writeFileSync(join(WORK, 'CHANGELOG.md'), `# Changelog

All notable changes to this project are documented here.
Format based on Keep a Changelog; versions follow SemVer.

## [0.1.0] — ${DATE}

Initial release — product overview of all platform capabilities (not a commit log).

### Reports
- Visual canvas designer, scheduled generation, broadcasting, PKI signing.

### Forms engine
- Visual builder, AI authoring, standalone embeddable forms.

[0.1.0]: https://github.com/TutatorDev/gallium-10/releases/tag/v0.1.0
`);
  git(WORK, ['add', '-A']);
  git(WORK, ['commit', '-m', 'feat: versioning + changelog automation and 0.1.0 product overview']);

  // ─────────────── PHASE 1 — first deploy (first-time guard) ──────────────────
  ok(!hasVTag(), 'phase 1: no v* tag yet → first-release path');
  // guard: NO bump, NO changelog generation.
  ok(readFileSync(join(WORK, 'version.txt'), 'utf8').trim() === '0.1.0', 'phase 1: version.txt stays 0.1.0 (no bump)');
  ok(node(WORK, ['scripts/verify-release.mjs']).status === 0, 'phase 1: verify-release passes on the committed 0.1.0');
  git(WORK, ['add', 'version.txt', 'package.json', 'apps/web/src/lib/version.generated.ts', 'CHANGELOG.md']);
  ok(git(WORK, ['diff', '--cached', '--quiet'], { allowFail: true }).status === 0, 'phase 1: nothing to commit (already in the PR)');
  git(WORK, ['tag', '-a', 'v0.1.0', '-m', 'Release v0.1.0']);
  ok(git(WORK, ['push', '--atomic', 'origin', 'HEAD:master', 'refs/tags/v0.1.0'], { allowFail: true }).status === 0, 'phase 1: atomic push of master + tag v0.1.0');

  const cl1 = readFileSync(join(WORK, 'CHANGELOG.md'), 'utf8');
  ok(/## \[0\.1\.0\]/.test(cl1) && /product overview/.test(cl1) && !/### Bug Fixes/.test(cl1), 'phase 1: CHANGELOG keeps the curated overview (no Bug Fixes, not regenerated)');
  const rel010 = node(WORK, ['scripts/generate-changelog.mjs', '0.1.0', '--stdout']);
  ok(rel010.status === 0 && /product overview/.test(rel010.stdout), 'phase 1: release notes for v0.1.0 emit the curated overview (D17)');

  // ───────────────── PHASE 2 — next deploy (automatic) ────────────────────────
  for (const [f, m] of [
    ['a.txt', 'feat(reports): visual before/after AI proposal preview'],
    ['b.txt', 'fix(designer): stray merge conflict marker'],
    ['c.txt', 'chore(ci): tune runner cache'],
  ]) { writeFileSync(join(WORK, f), 'x'); git(WORK, ['add', '-A']); git(WORK, ['commit', '-m', m]); }

  ok(hasVTag(), 'phase 2: v* tag exists → automatic path');
  const bump = node(WORK, ['scripts/bump-version.mjs', 'patch']);
  ok(bump.status === 0 && bump.stdout.trim() === '0.1.1', `phase 2: patch bump 0.1.0 → 0.1.1 (got "${bump.stdout.trim()}")`);
  writeVersionFiles('0.1.1');
  ok(node(WORK, ['scripts/generate-changelog.mjs', '0.1.1', '--write']).status === 0, 'phase 2: generate-changelog --write exits 0');
  ok(node(WORK, ['scripts/verify-release.mjs']).status === 0, 'phase 2: verify-release passes for 0.1.1');
  git(WORK, ['add', 'version.txt', 'package.json', 'apps/web/src/lib/version.generated.ts', 'CHANGELOG.md']);
  git(WORK, ['commit', '-m', 'chore(release): v0.1.1 [skip ci]']);
  git(WORK, ['tag', '-a', 'v0.1.1', '-m', 'Release v0.1.1']);
  ok(git(WORK, ['push', '--atomic', 'origin', 'HEAD:master', 'refs/tags/v0.1.1'], { allowFail: true }).status === 0, 'phase 2: atomic push of master + tag v0.1.1');

  const cl2 = readFileSync(join(WORK, 'CHANGELOG.md'), 'utf8');
  ok(cl2.indexOf('## [0.1.1]') < cl2.indexOf('## [0.1.0]'), 'phase 2: 0.1.1 prepended above the 0.1.0 overview');
  const sec011 = cl2.slice(cl2.indexOf('## [0.1.1]'), cl2.indexOf('## [0.1.0]'));
  ok(/### Features/.test(sec011) && /visual before\/after/.test(sec011), 'phase 2: 0.1.1 has Features (categorized from commits)');
  ok(/### Bug Fixes/.test(sec011) && /merge conflict marker/.test(sec011), 'phase 2: 0.1.1 has Bug Fixes');
  ok(/<details>/.test(sec011) && /### Chores/.test(sec011), 'phase 2: 0.1.1 folds chore(ci) into Internal changes');
  ok(/product overview/.test(cl2), 'phase 2: the 0.1.0 overview is preserved intact below');
  ok(/compare\/v0\.1\.0\.\.\.v0\.1\.1/.test(cl2), 'phase 2: compare-link spans v0.1.0...v0.1.1');

  const tags = git(ORIGIN, ['tag', '--list']).stdout.trim().split('\n').map((s) => s.trim()).sort();
  ok(tags.join(',') === 'v0.1.0,v0.1.1', `origin has both tags: ${tags.join(', ')}`);

  console.log(`\n${failures === 0 ? '✅ ALL PASS' : `❌ ${failures} FAILURE(S)`}  — guard (first 0.1.0) + automatic (0.1.1)`);
  process.exit(failures === 0 ? 0 : 1);
} finally {
  rmSync(root, { recursive: true, force: true });
}
