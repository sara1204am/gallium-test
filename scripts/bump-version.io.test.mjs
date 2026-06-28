// node:test — `node --test scripts/bump-version.io.test.mjs`
//
// I/O-path coverage for the versioning scripts (the pure `bumpSemver` is covered
// in bump-version.test.mjs). Both scripts resolve their files RELATIVE TO THEIR
// OWN LOCATION (ROOT = scriptDir/..), so each test copies the real script into a
// throwaway tmp dir laid out as the mirror it expects, then runs it as a real
// subprocess. The repo's own version.txt / package.json / version.generated.ts
// are never touched.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const SCRIPTS_DIR = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = join(SCRIPTS_DIR, '..');
const BUMP_SCRIPT = join(SCRIPTS_DIR, 'bump-version.mjs');
const GEN_SCRIPT = join(REPO_ROOT, 'apps', 'web', 'scripts', 'generate-version.ts');

function mkTmp(prefix) {
  return mkdtempSync(join(tmpdir(), prefix));
}

// ─── bump-version.mjs main() ────────────────────────────────────────────────
// tmp mirror: <root>/scripts/bump-version.mjs + <root>/version.txt + <root>/package.json

function runBump(root, kind) {
  const args = [join(root, 'scripts', 'bump-version.mjs')];
  if (kind !== undefined) args.push(kind);
  return spawnSync(process.execPath, args, { encoding: 'utf8' });
}

function seedBumpRoot({ version, pkg }) {
  const root = mkTmp('bump-io-');
  mkdirSync(join(root, 'scripts'), { recursive: true });
  copyFileSync(BUMP_SCRIPT, join(root, 'scripts', 'bump-version.mjs'));
  if (version !== null) writeFileSync(join(root, 'version.txt'), version);
  if (pkg !== null) writeFileSync(join(root, 'package.json'), `${JSON.stringify(pkg, null, 2)}\n`);
  return root;
}

test('bump main(): writes version.txt + package.json, default patch', () => {
  const root = seedBumpRoot({ version: '1.2.3\n', pkg: { name: 'x', version: '1.2.3', private: true } });
  try {
    const r = runBump(root); // no arg → patch
    assert.equal(r.status, 0, r.stderr);
    assert.equal(r.stdout.trim(), '1.2.4');
    // version.txt: bumped + trailing newline preserved
    assert.equal(readFileSync(join(root, 'version.txt'), 'utf8'), '1.2.4\n');
    // package.json: only `version` changed; 2-space indent + trailing newline + other keys intact
    assert.equal(
      readFileSync(join(root, 'package.json'), 'utf8'),
      `${JSON.stringify({ name: 'x', version: '1.2.4', private: true }, null, 2)}\n`,
    );
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('bump main(): minor/major from the CLI arg', () => {
  for (const [kind, expected] of [
    ['minor', '1.3.0'],
    ['major', '2.0.0'],
  ]) {
    const root = seedBumpRoot({ version: '1.2.3\n', pkg: { name: 'x', version: '1.2.3' } });
    try {
      const r = runBump(root, kind);
      assert.equal(r.status, 0, r.stderr);
      assert.equal(r.stdout.trim(), expected);
      assert.equal(readFileSync(join(root, 'version.txt'), 'utf8'), `${expected}\n`);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  }
});

test('bump main(): fail-closed (exit 1) on corrupt version.txt — leaves files untouched', () => {
  const root = seedBumpRoot({ version: 'not-a-semver\n', pkg: { name: 'x', version: '1.2.3' } });
  try {
    const r = runBump(root, 'patch');
    assert.equal(r.status, 1);
    assert.match(r.stderr, /not strict semver/);
    // package.json must NOT have been rewritten (the throw happens before any write)
    assert.match(readFileSync(join(root, 'package.json'), 'utf8'), /"version": "1\.2\.3"/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('bump main(): fail-closed (exit 1) on missing version.txt', () => {
  const root = seedBumpRoot({ version: null, pkg: { name: 'x', version: '1.2.3' } });
  try {
    const r = runBump(root, 'patch');
    assert.equal(r.status, 1);
    assert.match(r.stderr, /cannot read/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('bump main(): fail-closed (exit 1) on unknown bump kind', () => {
  const root = seedBumpRoot({ version: '1.2.3\n', pkg: { name: 'x', version: '1.2.3' } });
  try {
    const r = runBump(root, 'prerelease');
    assert.equal(r.status, 1);
    assert.match(r.stderr, /unknown bump kind/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

// ─── generate-version.ts (prebuild) ─────────────────────────────────────────
// Runs via tsx (an apps/web dependency), so cwd MUST be the real apps/web for
// module resolution; the SCRIPT arg is the tmp copy, which controls the paths.
// tmp mirror: <root>/version.txt + <root>/apps/web/scripts/generate-version.ts
//             → writes <root>/apps/web/src/lib/version.generated.ts

function runGenerate(root) {
  const script = join(root, 'apps', 'web', 'scripts', 'generate-version.ts');
  return spawnSync(process.execPath, ['--import', 'tsx', script], {
    cwd: join(REPO_ROOT, 'apps', 'web'),
    encoding: 'utf8',
  });
}

function seedGenRoot(version) {
  const root = mkTmp('gen-io-');
  mkdirSync(join(root, 'apps', 'web', 'scripts'), { recursive: true });
  mkdirSync(join(root, 'apps', 'web', 'src', 'lib'), { recursive: true });
  copyFileSync(GEN_SCRIPT, join(root, 'apps', 'web', 'scripts', 'generate-version.ts'));
  if (version !== null) writeFileSync(join(root, 'version.txt'), version);
  return root;
}

const genOut = (root) => join(root, 'apps', 'web', 'src', 'lib', 'version.generated.ts');

test('generate-version: writes the committed constant from version.txt', () => {
  const root = seedGenRoot('4.5.6\n');
  try {
    const r = runGenerate(root);
    assert.equal(r.status, 0, r.stderr);
    const out = readFileSync(genOut(root), 'utf8');
    assert.match(out, /AUTO-GENERATED by scripts\/generate-version\.ts/);
    assert.match(out, /export const APP_VERSION = '4\.5\.6';/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('generate-version: reproducible content (same input → identical APP_VERSION/GIT_COMMIT)', () => {
  const a = seedGenRoot('7.8.9\n');
  const b = seedGenRoot('7.8.9\n');
  // BUILD_DATE is the wall-clock build time by design (see generate-version.ts),
  // so it is the one line that legitimately differs between two runs — normalize
  // it, then assert the rest is byte-for-byte identical.
  const stripBuildDate = (s) =>
    s.replace(/^export const BUILD_DATE = '[^']*';$/m, "export const BUILD_DATE = '<volatile>';");
  try {
    assert.equal(runGenerate(a).status, 0);
    assert.equal(runGenerate(b).status, 0);
    assert.equal(
      stripBuildDate(readFileSync(genOut(a), 'utf8')),
      stripBuildDate(readFileSync(genOut(b), 'utf8')),
    );
  } finally {
    rmSync(a, { recursive: true, force: true });
    rmSync(b, { recursive: true, force: true });
  }
});

test('generate-version: fail-closed (non-zero exit) on non-semver version.txt', () => {
  const root = seedGenRoot('garbage\n');
  try {
    const r = runGenerate(root);
    assert.notEqual(r.status, 0);
    assert.match(r.stderr, /not strict semver/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

// ─── committed-constant sync guard ──────────────────────────────────────────
// Catches the drift the review flagged: the tracked version.generated.ts must
// reflect the current root version.txt (CI typecheck + next dev read this file).

test('committed version.generated.ts is in sync with version.txt', () => {
  const version = readFileSync(join(REPO_ROOT, 'version.txt'), 'utf8').trim();
  const committed = readFileSync(
    join(REPO_ROOT, 'apps', 'web', 'src', 'lib', 'version.generated.ts'),
    'utf8',
  );
  assert.match(
    committed,
    new RegExp(`export const APP_VERSION = '${version.replace(/\./g, '\\.')}';`),
    `version.generated.ts (${committed.match(/APP_VERSION = '([^']*)'/)?.[1]}) drifted from version.txt (${version}) — run \`pnpm --filter @ga10/web exec tsx scripts/generate-version.ts\``,
  );
});
