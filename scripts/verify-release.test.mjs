// node:test — `node --test scripts/verify-release.test.mjs`
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { extractAppVersion, checkConsistency } from './verify-release.mjs';

const gen = (v) => `// AUTO-GENERATED\nexport const APP_VERSION = '${v}';\n`;
const changelog = (v) => `# Changelog\n\n## [${v}] — 2026-06-26\n\n### Features\n- x\n`;

test('extractAppVersion: pulls the literal, or null', () => {
  assert.equal(extractAppVersion(gen('0.1.7')), '0.1.7');
  assert.equal(extractAppVersion(`export const APP_VERSION = "1.2.3";`), '1.2.3');
  assert.equal(extractAppVersion('no version here'), null);
});

test('checkConsistency: all aligned → no errors', () => {
  const errs = checkConsistency({
    versionTxt: '0.1.7\n', pkgVersion: '0.1.7', genSrc: gen('0.1.7'), changelog: changelog('0.1.7'),
  });
  assert.deepEqual(errs, []);
});

test('checkConsistency: package.json mismatch is reported', () => {
  const errs = checkConsistency({
    versionTxt: '0.1.7', pkgVersion: '0.1.6', genSrc: gen('0.1.7'), changelog: changelog('0.1.7'),
  });
  assert.equal(errs.length, 1);
  assert.match(errs[0], /package\.json#version/);
});

test('checkConsistency: generated-constant mismatch is reported', () => {
  const errs = checkConsistency({
    versionTxt: '0.1.7', pkgVersion: '0.1.7', genSrc: gen('0.1.6'), changelog: changelog('0.1.7'),
  });
  assert.equal(errs.length, 1);
  assert.match(errs[0], /APP_VERSION/);
});

test('checkConsistency: missing CHANGELOG section is reported', () => {
  const errs = checkConsistency({
    versionTxt: '0.1.7', pkgVersion: '0.1.7', genSrc: gen('0.1.7'), changelog: '# Changelog\n',
  });
  assert.equal(errs.length, 1);
  assert.match(errs[0], /no "## \[0\.1\.7\]" section/);
});

test('checkConsistency: strict equality, not substring (0.1.6 ⊄ 10.1.6)', () => {
  // genSrc carries 10.1.6; version.txt is 0.1.6 → a naive includes() would pass.
  const errs = checkConsistency({
    versionTxt: '0.1.6', pkgVersion: '0.1.6', genSrc: gen('10.1.6'), changelog: changelog('0.1.6'),
  });
  assert.equal(errs.length, 1);
  assert.match(errs[0], /APP_VERSION "10\.1\.6" != version\.txt "0\.1\.6"/);
});
