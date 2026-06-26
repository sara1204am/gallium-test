// node:test — `node --test scripts/generate-changelog.test.mjs`
//
// Covers the PURE core of generate-changelog.mjs (parsing, classification,
// section building, idempotent upsert, compare-links). The git/FS I/O in main()
// is exercised indirectly by CI.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  parseCommit,
  isReleaseCommit,
  hasNotableChanges,
  buildChangelogSection,
  compareLink,
  upsertSection,
  extractSection,
} from './generate-changelog.mjs';

// ─── parsing ─────────────────────────────────────────────────────────────────

test('parseCommit: type / scope / subject', () => {
  assert.deepEqual(parseCommit('feat(reports): add export'), {
    conventional: true, type: 'feat', scope: 'reports', desc: 'add export', breaking: false,
  });
  assert.deepEqual(parseCommit('fix: a bug'), {
    conventional: true, type: 'fix', scope: '', desc: 'a bug', breaking: false,
  });
});

test('parseCommit: non-conventional → conventional:false', () => {
  const p = parseCommit('just some free text');
  assert.equal(p.conventional, false);
  assert.equal(p.subject, 'just some free text');
});

test('parseCommit: BREAKING via `!` or footer', () => {
  assert.equal(parseCommit('feat(api)!: drop v1').breaking, true);
  assert.equal(parseCommit('feat(api): change', 'BREAKING CHANGE: removed field').breaking, true);
  assert.equal(parseCommit('feat(api): change', 'just a body').breaking, false);
});

// ─── filtering (D13) ─────────────────────────────────────────────────────────

test('isReleaseCommit: only chore(release), not any [skip ci]', () => {
  assert.equal(isReleaseCommit(parseCommit('chore(release): v0.1.7 [skip ci]')), true);
  assert.equal(isReleaseCommit(parseCommit('chore: tidy')), false);
  // a legit commit that happens to carry [skip ci] is NOT filtered
  assert.equal(isReleaseCommit(parseCommit('feat(ci): cache deps [skip ci]')), false);
});

test('chore(release) is dropped but a [skip ci] feat survives in the section', () => {
  const md = buildChangelogSection(
    [
      { subject: 'chore(release): v0.1.7 [skip ci]', body: '' },
      { subject: 'feat(ci): cache deps [skip ci]', body: '' },
    ],
    '0.1.7', '2026-06-25',
  );
  assert.ok(!md.includes('v0.1.7 [skip ci]'), 'release commit excluded');
  assert.ok(md.includes('cache deps [skip ci]'), 'legit [skip ci] commit kept');
});

// ─── classification (D4 / D2) ────────────────────────────────────────────────

test('two-level relevance: visible vs internal vs other', () => {
  const md = buildChangelogSection(
    [
      { subject: 'feat(a): new thing' },
      { subject: 'fix(b): squashed' },
      { subject: 'perf(c): faster' },
      { subject: 'refactor(d): tidy' },
      { subject: 'docs(e): notes' },
      { subject: 'chore(f): bump' },
      { subject: 'ci(g): pipeline' },
      { subject: 'random freeform commit' },
    ],
    '1.0.0', '2026-06-25',
  );
  // Visible headings
  assert.ok(md.includes('### Features'));
  assert.ok(md.includes('### Bug Fixes'));
  assert.ok(md.includes('### Performance'));
  // Folded internal block
  assert.ok(md.includes('<details>'));
  assert.ok(md.includes('<summary>Internal changes</summary>'));
  assert.ok(md.includes('### Refactors'));
  assert.ok(md.includes('### Documentation'));
  assert.ok(md.includes('### Chores'));
  // chore + ci collapse into one Chores bucket
  assert.ok(md.includes('- **f:** bump'));
  assert.ok(md.includes('- **g:** pipeline'));
  // Non-conventional → visible Other changes
  assert.ok(md.includes('### Other changes'));
  assert.ok(md.includes('- random freeform commit'));
  // Other changes is NOT inside the folded block
  assert.ok(md.indexOf('### Other changes') < md.indexOf('<details>'));
});

test('BREAKING gets its own prominent section', () => {
  const md = buildChangelogSection([{ subject: 'feat(api)!: drop v1' }], '2.0.0', '2026-06-25');
  assert.ok(md.includes('### ⚠ BREAKING CHANGES'));
  assert.ok(md.includes('- **api:** drop v1'));
});

test('no internal commits → no <details> block', () => {
  const md = buildChangelogSection([{ subject: 'feat(a): x' }], '1.0.0', '2026-06-25');
  assert.ok(!md.includes('<details>'));
});

test('hasNotableChanges ignores the release commit', () => {
  assert.equal(hasNotableChanges([{ subject: 'chore(release): v1 [skip ci]' }]), false);
  assert.equal(hasNotableChanges([{ subject: 'feat: x' }]), true);
});

// ─── initial mode (D3) ───────────────────────────────────────────────────────

test('initial mode emits a minimal entry, not the whole history', () => {
  const md = buildChangelogSection([], '0.1.7', '2026-06-25', { initial: true });
  assert.ok(md.includes('## [0.1.7] — 2026-06-25'));
  assert.ok(md.includes('Initial automated release'));
  assert.ok(!md.includes('### Features'));
});

// ─── compare-link (D8) ───────────────────────────────────────────────────────

test('compareLink: compare URL when a previous tag exists', () => {
  assert.equal(
    compareLink('0.1.7', 'v0.1.6'),
    '[0.1.7]: https://github.com/TutatorDev/gallium-10/compare/v0.1.6...v0.1.7',
  );
});

test('compareLink: releases/tag URL for the first version', () => {
  assert.equal(
    compareLink('0.1.7', null),
    '[0.1.7]: https://github.com/TutatorDev/gallium-10/releases/tag/v0.1.7',
  );
});

// ─── idempotent upsert (D11) + extractSection (D17) ──────────────────────────

test('upsertSection: inserts under the header with the link at the foot', () => {
  const section = buildChangelogSection([{ subject: 'feat(a): x' }], '0.1.7', '2026-06-25');
  const { md, replaced } = upsertSection('', '0.1.7', section, compareLink('0.1.7', 'v0.1.6'));
  assert.equal(replaced, false);
  assert.ok(md.startsWith('# Changelog'));
  assert.ok(md.includes('## [0.1.7] — 2026-06-25'));
  assert.ok(md.trimEnd().endsWith('[0.1.7]: https://github.com/TutatorDev/gallium-10/compare/v0.1.6...v0.1.7'));
});

test('upsertSection: re-running the same version replaces (no duplicate), reports replaced', () => {
  const link = compareLink('0.1.7', 'v0.1.6');
  const first = upsertSection('', '0.1.7', buildChangelogSection([{ subject: 'feat(a): x' }], '0.1.7', '2026-06-25'), link);
  const second = upsertSection(first.md, '0.1.7', buildChangelogSection([{ subject: 'feat(a): y' }], '0.1.7', '2026-06-26'), link);
  assert.equal(second.replaced, true);
  // exactly one section heading for the version
  assert.equal(second.md.match(/## \[0\.1\.7\]/g).length, 1);
  // exactly one link line for the version
  assert.equal(second.md.match(/^\[0\.1\.7\]:/gm).length, 1);
  // content reflects the re-run
  assert.ok(second.md.includes('- **a:** y'));
  assert.ok(!second.md.includes('- **a:** x'));
});

test('upsertSection: a newer version is prepended above the older one', () => {
  const a = upsertSection('', '0.1.7', buildChangelogSection([{ subject: 'feat(a): seven' }], '0.1.7', '2026-06-25'), compareLink('0.1.7', 'v0.1.6'));
  const b = upsertSection(a.md, '0.1.8', buildChangelogSection([{ subject: 'feat(a): eight' }], '0.1.8', '2026-06-26'), compareLink('0.1.8', 'v0.1.7'));
  assert.ok(b.md.indexOf('## [0.1.8]') < b.md.indexOf('## [0.1.7]'), '0.1.8 above 0.1.7');
  // both link lines present
  assert.ok(/^\[0\.1\.8\]:/m.test(b.md));
  assert.ok(/^\[0\.1\.7\]:/m.test(b.md));
});

test('extractSection: returns an existing version section, or null', () => {
  const { md } = upsertSection('', '0.1.7', buildChangelogSection([{ subject: 'feat(a): x' }], '0.1.7', '2026-06-25'), compareLink('0.1.7', 'v0.1.6'));
  const got = extractSection(md, '0.1.7');
  assert.ok(got.startsWith('## [0.1.7] — 2026-06-25'));
  assert.ok(got.includes('- **a:** x'));
  assert.equal(extractSection(md, '9.9.9'), null);
});
