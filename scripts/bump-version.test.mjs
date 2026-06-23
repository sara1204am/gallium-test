// node:test — `node --test scripts/bump-version.test.mjs`
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bumpSemver } from './bump-version.mjs';

// ─── increment ───────────────────────────────────────────────────────────

test('patch bump (default kind)', () => {
  assert.equal(bumpSemver('0.1.0'), '0.1.1');
  assert.equal(bumpSemver('1.2.3', 'patch'), '1.2.4');
  assert.equal(bumpSemver('9.9.9', 'patch'), '9.9.10');
});

test('minor bump resets patch', () => {
  assert.equal(bumpSemver('0.1.0', 'minor'), '0.2.0');
  assert.equal(bumpSemver('1.2.3', 'minor'), '1.3.0');
});

test('major bump resets minor + patch', () => {
  assert.equal(bumpSemver('0.1.0', 'major'), '1.0.0');
  assert.equal(bumpSemver('1.2.3', 'major'), '2.0.0');
});

test('multi-digit components do not lexically sort', () => {
  assert.equal(bumpSemver('10.20.30', 'patch'), '10.20.31');
  assert.equal(bumpSemver('10.20.30', 'minor'), '10.21.0');
  assert.equal(bumpSemver('10.20.30', 'major'), '11.0.0');
});

// ─── fail-closed ───────────────────────────────────────────────────────────

test('throws on unknown bump kind', () => {
  assert.throws(() => bumpSemver('1.0.0', 'pacth'), /unknown bump kind/);
  assert.throws(() => bumpSemver('1.0.0', 'prerelease'), /unknown bump kind/);
});

test('throws on non-strict-semver input', () => {
  for (const bad of ['', '1', '1.2', '1.2.3.4', 'v1.2.3', '1.2.x', ' 1.2.3', 'abc']) {
    assert.throws(() => bumpSemver(bad), /not strict semver/, `should reject "${bad}"`);
  }
});
