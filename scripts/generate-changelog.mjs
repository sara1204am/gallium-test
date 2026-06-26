#!/usr/bin/env node
// Generate the CHANGELOG section for a release version from conventional commits.
// Single source of truth for the version text: the caller passes `$(cat version.txt)`.
//
//   node scripts/generate-changelog.mjs <version> [--write | --stdout]   (default: --stdout)
//
// Used by:
//   - CI deploy on merge to master (.github/workflows/deploy.yml): --write → prepends
//     the section to CHANGELOG.md and commits it with the version bump.
//   - CI release on tag push (.github/workflows/release.yml): --stdout → body of the
//     GitHub Release.
//
// No external dependencies (no `conventional-changelog` / `release-please`) — same
// Node-pure, offline-friendly pattern as bump-version.mjs, with a pure core
// (parsing + section building + idempotent upsert) split from the git/FS I/O so it
// is unit-testable (see generate-changelog.test.mjs).
//
// Commit range (D3):
//   - last `v*` tag present  → <lastTag>..HEAD
//   - no tag but CHANGELOG_BASELINE set → <BASELINE>..HEAD
//   - neither → minimal "Initial automated release" entry (does NOT walk all history)

import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { spawnSync } from 'node:child_process';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const CHANGELOG_FILE = join(ROOT, 'CHANGELOG.md');
const REPO = 'TutatorDev/gallium-10';
const SEMVER = /^\d+\.\d+\.\d+$/;

const CHANGELOG_HEADER = `# Changelog

All notable changes to this project are documented here.
Format based on Keep a Changelog; versions follow SemVer.
`;

// ─── pure: parsing ───────────────────────────────────────────────────────────

// type(scope)!: subject  — scope and the breaking `!` are optional.
const CONVENTIONAL = /^(\w+)(?:\(([^)]*)\))?(!)?:\s*(.+)$/;

/** Unique issue/PR numbers referenced anywhere in the subject + body (`#NN`). */
export function extractIssues(text) {
  return [...new Set([...String(text).matchAll(/#(\d+)/g)].map((m) => m[1]))];
}

// Visible sections (always shown), in render order.
const VISIBLE = [
  ['feat', 'Features'],
  ['fix', 'Bug Fixes'],
  ['perf', 'Performance'],
];
// Internal sections (folded under <details>), in render order. chore/ci/build/style
// all collapse into the single "Chores" bucket keyed by `chore`.
const INTERNAL = [
  ['refactor', 'Refactors'],
  ['docs', 'Documentation'],
  ['test', 'Tests'],
  ['chore', 'Chores'],
];
const CHORE_TYPES = new Set(['chore', 'ci', 'build', 'style']);
const KNOWN_TYPES = new Set(['feat', 'fix', 'perf', 'refactor', 'docs', 'test', ...CHORE_TYPES]);

/**
 * Parse one commit (subject + optional body) into a classified record. `meta`
 * carries the git-derived hash/author so the section builder can link each entry
 * (D-traceability) and attribute the release — they default to empty so the pure
 * string-only call sites (tests, --stdout previews) keep working unchanged.
 */
export function parseCommit(subject, body = '', meta = {}) {
  const trace = { hash: meta.hash || '', author: meta.author || '', issues: extractIssues(`${subject} ${body}`) };
  const m = CONVENTIONAL.exec(String(subject).trim());
  if (!m) return { conventional: false, subject: String(subject).trim(), ...trace };
  const [, type, scope = '', bang, desc] = m;
  const breaking = bang === '!' || /^BREAKING[ -]CHANGE:/m.test(body);
  // Conventional-commit `BREAKING CHANGE:` footer text (the migration / action-
  // required note). Surfaced in the ⚠ section so a breaking entry carries its
  // explanation, not just the subject. Multi-line footers collapse to one line.
  const bf = /^BREAKING[ -]CHANGE:\s*([\s\S]+)$/m.exec(body);
  const breakingDesc = bf ? bf[1].replace(/\s+/g, ' ').trim() : '';
  return { conventional: true, type: type.toLowerCase(), scope: scope || '', desc: desc.trim(), breaking, breakingDesc, ...trace };
}

/**
 * The auto-bump release commit (`chore(release): vX.Y.Z`). Filtered out of every
 * changelog. NOTE (D13): we match ONLY this pattern, not any `[skip ci]` subject —
 * a legitimate PR that happens to carry `[skip ci]` still appears in the changelog.
 */
export function isReleaseCommit(parsed) {
  return parsed.conventional && parsed.type === 'chore' && parsed.scope === 'release';
}

const notRelease = (commits) =>
  commits
    .map((c) => (typeof c === 'string' ? parseCommit(c) : parseCommit(c.subject, c.body, { hash: c.hash, author: c.author })))
    .filter((p) => !isReleaseCommit(p));

/** Any notable change to render (drives the --stdout empty-section fallback, D17). */
export function hasNotableChanges(commits) {
  return notRelease(commits).length > 0;
}

// ─── pure: traceability + QA enrichment ──────────────────────────────────────

// commit `scope` → the app route(s)/area it touches, so each release surfaces a
// QA surface map. Unmapped scopes are simply omitted (no noise). Keep this loose
// and additive — a missing entry only means "no area hint", never an error.
const SCOPE_AREAS = {
  reports: '/admin/reports, /reports',
  insights: '/insights',
  beneficiaries: '/beneficiaries',
  forms: '/forms',
  'form-engine': '/admin/forms',
  designer: '/admin/reports (designer)',
  wizard: '/admin/reports (wizard)',
  portal: '/portal',
  auth: '/(auth)',
  dms: '/documents',
  library: '/library',
  'address-book': '/address-book',
  offices: '/admin/offices',
  catalogs: '/admin/catalogs',
  consent: '/consent',
  notifications: '/notifications',
  alerts: '/admin/alerts',
  storage: 'MinIO storage',
  ci: 'CI / release pipeline',
  web: 'app shell',
};

/** `([`hash`](…/commit/hash))` for an entry — empty when no hash is available. */
const commitLink = (hash, repo) =>
  hash ? ` ([\`${hash}\`](https://github.com/${repo}/commit/${hash}))` : '';

/** ` [#NN](…/issues/NN) …` for referenced issues — empty when none. */
const issueLinks = (issues, repo) =>
  issues && issues.length
    ? ` ${issues.map((n) => `[#${n}](https://github.com/${repo}/issues/${n})`).join(' ')}`
    : '';

/** `> **Areas touched:** …` blockquote from the mapped scopes present (or ''). */
function areasLine(parsed) {
  const areas = [...new Set(parsed.map((p) => SCOPE_AREAS[p.scope]).filter(Boolean))];
  return areas.length ? `> **Areas touched:** ${areas.join(' · ')}\n` : '';
}

/** `_Contributors: …_` from the distinct commit authors (or '' when unknown). */
function contributorsLine(parsed) {
  const names = [...new Set(parsed.map((p) => p.author).filter(Boolean))].sort();
  return names.length ? `_Contributors: ${names.join(', ')}_` : '';
}

// ─── pure: section building ──────────────────────────────────────────────────

const bullet = (c, repo = REPO) =>
  `${c.scope ? `- **${c.scope}:** ${c.desc}` : `- ${c.desc}`}${commitLink(c.hash, repo)}${issueLinks(c.issues, repo)}`;

/** Breaking-section bullet: the normal bullet plus the `BREAKING CHANGE:` footer
 *  text (the action-required / migration note) when the commit carries one. */
const breakingBullet = (c, repo = REPO) =>
  c.breakingDesc ? `${bullet(c, repo)}. **BREAKING:** ${c.breakingDesc}` : bullet(c, repo);

/**
 * Build the markdown section for `version`. Two-level relevance (D4): feat/fix/perf
 * + ⚠ BREAKING are always visible; refactor/docs/test/chore fold under <details>;
 * anything non-conventional lands in a visible "Other changes" bucket (D2).
 * Returns the section text WITHOUT the compare-link reference (managed separately).
 */
export function buildChangelogSection(commits, version, dateISO, { initial = false, repo = REPO } = {}) {
  const out = [`## [${version}] — ${dateISO}`, ''];

  if (initial) {
    out.push('Initial automated release. Prior history predates the automated changelog.');
    return out.join('\n').trimEnd() + '\n';
  }

  const parsed = notRelease(commits);
  const breaking = parsed.filter((p) => p.breaking);
  const buckets = new Map(); // key → bullets
  const other = [];
  for (const p of parsed) {
    // A breaking change is rendered ONCE, in the prominent ⚠ BREAKING CHANGES
    // section — never also folded under its type bucket (e.g. Features) or the
    // "Other changes" bucket. Keeps the highlighted entry from duplicating.
    if (p.breaking) continue;
    if (p.conventional && KNOWN_TYPES.has(p.type)) {
      const key = CHORE_TYPES.has(p.type) ? 'chore' : p.type;
      if (!buckets.has(key)) buckets.set(key, []);
      buckets.get(key).push(p);
    } else {
      other.push(p);
    }
  }

  // QA surface map (criterion 7): a blockquote of the routes the release touched,
  // derived from the commit scopes. Empty when no scope maps to a known area.
  const areas = areasLine(parsed);
  if (areas) out.push(areas);

  const renderSection = (title, items) => {
    out.push(`### ${title}`, ...items.map((c) => bullet(c, repo)), '');
  };

  // Visible block — breaking entries carry their `BREAKING CHANGE:` footer.
  if (breaking.length) {
    out.push('### ⚠ BREAKING CHANGES', ...breaking.map((c) => breakingBullet(c, repo)), '');
  }
  for (const [type, title] of VISIBLE) {
    if (buckets.has(type)) renderSection(title, buckets.get(type));
  }
  if (other.length) {
    out.push('### Other changes', ...other.map((p) => `- ${p.subject}${commitLink(p.hash, repo)}${issueLinks(p.issues, repo)}`), '');
  }

  // Internal block (folded) — only when at least one internal bucket has entries
  const internalPresent = INTERNAL.filter(([type]) => buckets.has(type));
  if (internalPresent.length) {
    out.push('<details>', '<summary>Internal changes</summary>', '');
    for (const [type, title] of internalPresent) renderSection(title, buckets.get(type));
    out.push('</details>', '');
  }

  if (!areas && out.length === 2) out.push('_No notable changes._', ''); // heading only → nothing classified

  // Per-release attribution (criterion 6) — distinct authors, kept off the bullets.
  const contributors = contributorsLine(parsed);
  if (contributors) out.push(contributors, '');

  return out.join('\n').replace(/\n{3,}/g, '\n\n').trimEnd() + '\n';
}

/** Compare-link reference line (D8). First version (no prevTag) → releases/tag link. */
export function compareLink(version, prevTag, repo = REPO) {
  const tag = `v${version}`;
  return prevTag
    ? `[${version}]: https://github.com/${repo}/compare/${prevTag}...${tag}`
    : `[${version}]: https://github.com/${repo}/releases/tag/${tag}`;
}

// ─── pure: idempotent CHANGELOG.md upsert ────────────────────────────────────

const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Extract the existing `## [version]` section from a CHANGELOG (or null). */
export function extractSection(md, version) {
  const re = new RegExp(
    `(?:^|\\n)(## \\[${escapeRe(version)}\\][\\s\\S]*?)(?=\\n## \\[|\\n\\[[^\\]]+\\]:\\s|$)`,
  );
  const m = re.exec(md);
  return m ? m[1].trim() : null;
}

/**
 * Insert (or idempotently replace) the `version` section at the top of the body and
 * upsert its compare-link in the foot link block. Returns `{ md, replaced }` —
 * `replaced` is true when an existing section for the same version was overwritten
 * (D11: the caller warns, since manual edits to that section are lost).
 */
export function upsertSection(md, version, section, linkLine) {
  const base = md && md.trim() ? md : CHANGELOG_HEADER;

  // Pull link-reference lines out of the document; re-emitted as a foot block.
  const linkLines = [];
  const nonLink = [];
  for (const ln of base.split('\n')) {
    if (/^\[[^\]]+\]:\s/.test(ln)) linkLines.push(ln);
    else nonLink.push(ln);
  }
  let text = nonLink.join('\n');

  // Remove an existing section for this version (idempotent re-run).
  const secRe = new RegExp(`\\n?## \\[${escapeRe(version)}\\][\\s\\S]*?(?=\\n## \\[|$)`);
  const replaced = secRe.test(text);
  if (replaced) text = text.replace(secRe, '');

  // Split header (before the first "## [") from the remaining sections.
  const firstSec = text.search(/\n## \[/);
  const header = (firstSec >= 0 ? text.slice(0, firstSec) : text).trimEnd();
  const rest = firstSec >= 0 ? text.slice(firstSec).trim() : '';

  // Link block: drop any existing line for this version, newest on top.
  const token = `[${version}]:`;
  const links = linkLines.filter((l) => !l.startsWith(token));
  links.unshift(linkLine);

  const parts = [header, '', section.trim()];
  if (rest) parts.push('', rest);
  parts.push('', links.join('\n'));
  return { md: parts.join('\n').replace(/\n{3,}/g, '\n\n').trimEnd() + '\n', replaced };
}

// ─── I/O: git + filesystem (not unit-tested; covered indirectly in CI) ───────

function git(args) {
  const r = spawnSync('git', args, { cwd: ROOT, encoding: 'utf8' });
  if (r.status !== 0) throw new Error(`git ${args.join(' ')} failed: ${(r.stderr || '').trim()}`);
  return r.stdout;
}

function lastVersionTag() {
  const out = git(['tag', '--list', 'v*', '--sort=-v:refname']).trim();
  return out ? out.split('\n')[0].trim() : null;
}

function commitsInRange(range) {
  const REC = '\x1e'; // record separator
  const FLD = '\x1f'; // field separator
  // %h short hash + %an author feed per-entry commit links and the contributors
  // line; %s/%b are the subject/body the parser classifies.
  const out = git([
    'log',
    '--no-merges',
    `--pretty=format:%h${FLD}%an${FLD}%s${FLD}%b${REC}`,
    ...(range ? [range] : []),
  ]);
  return out
    .split(REC)
    .map((r) => r.trim())
    .filter(Boolean)
    .map((r) => {
      const [hash = '', author = '', subject = '', body = ''] = r.split(FLD);
      return { hash: hash.trim(), author: author.trim(), subject: subject.trim(), body: body.trim() };
    });
}

function main() {
  function fail(msg) {
    console.error(`generate-changelog: ${msg}`);
    process.exit(1);
  }

  const version = process.argv[2];
  if (!version || !SEMVER.test(version)) {
    fail('usage: generate-changelog <semver> [--write | --stdout]');
  }
  const write = process.argv.includes('--write');

  // Resolve the commit range (D3).
  const lastTag = lastVersionTag();
  const baseline = process.env.CHANGELOG_BASELINE || null;
  let range = null;
  let initial = false;
  let modeDesc;
  if (lastTag) {
    range = `${lastTag}..HEAD`;
    modeDesc = `range ${range}`;
  } else if (baseline) {
    range = `${baseline}..HEAD`;
    modeDesc = `baseline ${range}`;
  } else {
    initial = true;
    modeDesc = 'initial (no prior v* tag)';
  }
  console.error(`generate-changelog: ${modeDesc}`);

  const commits = initial ? [] : commitsInRange(range);
  const dateISO = new Date().toISOString().slice(0, 10);
  const section = buildChangelogSection(commits, version, dateISO, { initial });
  const link = compareLink(version, lastTag);

  if (write) {
    const existing = existsSync(CHANGELOG_FILE) ? readFileSync(CHANGELOG_FILE, 'utf8') : '';
    const { md, replaced } = upsertSection(existing, version, section, link);
    if (replaced) {
      console.error(`generate-changelog: ⚠ replaced existing [${version}] section — manual edits overwritten`);
    }
    writeFileSync(CHANGELOG_FILE, md);
    // D15: surface the (possibly degraded) mode in the GitHub Actions job summary.
    if (process.env.GITHUB_ACTIONS) console.log(`::notice::changelog ${modeDesc}${replaced ? ' (replaced existing section)' : ''}`);
    return;
  }

  // --stdout (default). D17: when the range yields nothing (empty/initial) but a
  // section for this version already exists (e.g. the hand-authored 0.1.0 product
  // overview on the first tag), emit that existing section instead of a hollow one
  // — so the GitHub Release shows real notes and the empty-notes guard never trips.
  if ((initial || !hasNotableChanges(commits)) && existsSync(CHANGELOG_FILE)) {
    const existingSection = extractSection(readFileSync(CHANGELOG_FILE, 'utf8'), version);
    if (existingSection) {
      process.stdout.write(`${existingSection}\n`);
      return;
    }
  }
  process.stdout.write(`${section.trim()}\n\n${link}\n`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main();
