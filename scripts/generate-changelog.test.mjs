// node:test — `node --test scripts/generate-changelog.test.mjs`
//
// Covers the PURE core of generate-changelog.mjs (parsing, classification,
// section building, idempotent upsert, compare-links). The git/FS I/O in main()
// is exercised indirectly by CI.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  parseCommit,
  extractIssues,
  isReleaseCommit,
  hasNotableChanges,
  buildChangelogSection,
  compareLink,
  upsertSection,
  extractSection,
} from './generate-changelog.mjs';

// ─── parsing ─────────────────────────────────────────────────────────────────

test('parseCommit: type / scope / subject (+ empty trace defaults)', () => {
  assert.deepEqual(parseCommit('feat(reports): add export'), {
    conventional: true, type: 'feat', scope: 'reports', desc: 'add export', breaking: false,
    breakingDesc: '', hash: '', author: '', issues: [],
  });
  assert.deepEqual(parseCommit('fix: a bug'), {
    conventional: true, type: 'fix', scope: '', desc: 'a bug', breaking: false,
    breakingDesc: '', hash: '', author: '', issues: [],
  });
});

test('parseCommit: carries hash / author / issues from meta + body', () => {
  const p = parseCommit('feat(reports): add export (#12)', 'closes #34', { hash: 'abc1234', author: 'Sara' });
  assert.equal(p.hash, 'abc1234');
  assert.equal(p.author, 'Sara');
  assert.deepEqual(p.issues, ['12', '34']);
});

test('extractIssues: unique #NN across text, in order', () => {
  assert.deepEqual(extractIssues('fixes #7 and #7 and #9'), ['7', '9']);
  assert.deepEqual(extractIssues('no refs here'), []);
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

test('BREAKING gets its own prominent section, listed ONCE (not also under its type)', () => {
  const md = buildChangelogSection(
    [{ subject: 'feat(api)!: drop v1' }, { subject: 'feat(ui): add button' }],
    '2.0.0', '2026-06-25',
  );
  assert.ok(md.includes('### ⚠ BREAKING CHANGES'));
  assert.ok(md.includes('- **api:** drop v1'));
  // the breaking commit appears only in the breaking section, never duplicated
  // under ### Features; the non-breaking feat still shows under Features.
  assert.equal(md.split('- **api:** drop v1').length - 1, 1, 'breaking listed exactly once');
  assert.ok(md.indexOf('- **api:** drop v1') < md.indexOf('### Features'), 'breaking is above Features');
  assert.ok(md.includes('- **ui:** add button'), 'non-breaking feat still under Features');
});

test('breaking entry surfaces the BREAKING CHANGE footer (action-required note)', () => {
  const md = buildChangelogSection(
    [{
      hash: 'h1', subject: 'feat(auth)!: split staff/portal token secrets',
      body: 'BREAKING CHANGE: set PORTAL_JWT_SECRET (>=32 chars) in every environment\nbefore deploy.',
    }],
    '2.0.0', '2026-06-25',
  );
  assert.ok(md.includes('### ⚠ BREAKING CHANGES'));
  // footer text is appended to the breaking bullet, collapsed to one line
  assert.ok(
    md.includes('**BREAKING:** set PORTAL_JWT_SECRET (>=32 chars) in every environment before deploy.'),
    'BREAKING CHANGE footer surfaced',
  );
});

test('breaking via `!` with no footer renders the subject only (no empty BREAKING note)', () => {
  const md = buildChangelogSection([{ subject: 'feat(api)!: drop v1' }], '2.0.0', '2026-06-25');
  assert.ok(md.includes('- **api:** drop v1'));
  assert.ok(!md.includes('**BREAKING:**'), 'no dangling BREAKING label when there is no footer');
});

test('no internal commits → no <details> block', () => {
  const md = buildChangelogSection([{ subject: 'feat(a): x' }], '1.0.0', '2026-06-25');
  assert.ok(!md.includes('<details>'));
});

// ─── traceability + QA enrichment (3.1–3.4) ──────────────────────────────────

test('entries link to their commit + referenced issues when hash/issues present', () => {
  const md = buildChangelogSection(
    [{ hash: 'a1b2c3d', author: 'Sara', subject: 'feat(reports): export (#42)', body: '' }],
    '0.2.0', '2026-06-25',
  );
  assert.ok(md.includes('([`a1b2c3d`](https://github.com/TutatorDev/gallium-10/commit/a1b2c3d))'), 'commit link');
  assert.ok(md.includes('[#42](https://github.com/TutatorDev/gallium-10/issues/42)'), 'issue link');
});

test('bullets without a hash stay plain (string commits / previews)', () => {
  const md = buildChangelogSection([{ subject: 'feat(a): x' }], '1.0.0', '2026-06-25');
  assert.ok(md.includes('- **a:** x'));
  assert.ok(!md.includes('/commit/'), 'no commit link when hash absent');
});

test('Areas touched blockquote lists mapped scopes; unmapped scopes omitted', () => {
  const md = buildChangelogSection(
    [{ hash: 'h1', subject: 'feat(reports): a' }, { hash: 'h2', subject: 'fix(zzz): b' }],
    '0.2.0', '2026-06-25',
  );
  const areasLine = md.split('\n').find((l) => l.startsWith('> **Areas touched:**'));
  assert.ok(/\/admin\/reports/.test(areasLine), 'reports area present');
  // the unmapped `zzz` scope still renders as a bullet, but contributes no area.
  assert.ok(!areasLine.includes('zzz'), 'unmapped scope contributes no area');
  assert.ok(md.includes('- **zzz:** b'), 'unmapped scope still shown as a bullet');
  // the blockquote sits above the first section heading
  assert.ok(md.indexOf('Areas touched') < md.indexOf('### Features'));
});

test('contributors line lists distinct authors, sorted, off the bullets', () => {
  const md = buildChangelogSection(
    [
      { hash: 'h1', author: 'Sara', subject: 'feat(a): x' },
      { hash: 'h2', author: 'Abel', subject: 'fix(b): y' },
      { hash: 'h3', author: 'Sara', subject: 'docs(c): z' },
    ],
    '0.2.0', '2026-06-25',
  );
  assert.ok(md.includes('_Contributors: Abel, Sara_'), 'distinct + sorted');
  assert.equal(md.match(/Sara/g).length, 1, 'Sara appears once (not per bullet)');
});

test('repo override is honoured in links', () => {
  const md = buildChangelogSection(
    [{ hash: 'deadbee', subject: 'feat(a): x' }],
    '0.2.0', '2026-06-25', { repo: 'acme/widgets' },
  );
  assert.ok(md.includes('https://github.com/acme/widgets/commit/deadbee'));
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
