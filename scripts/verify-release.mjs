#!/usr/bin/env node
// Pre-tag release consistency gate (D14). A git tag is permanent, so before the
// deploy cuts `vX.Y.Z` this asserts the three version sources agree AND the
// CHANGELOG has a section for that version. Fails closed (exit 1) on any mismatch.
//
//   node scripts/verify-release.mjs
//
// Used by .github/workflows/deploy.yml (step "Verify release consistency"). The
// pure check is split from the file I/O so it is unit-testable (see
// verify-release.test.mjs). Comparison is by STRICT EQUALITY on a regex-extracted
// APP_VERSION — never a substring `includes`, which would false-positive (e.g.
// "0.1.6" ⊂ "10.1.6"). No external dependencies.

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

const APP_VERSION_RE = /APP_VERSION\s*=\s*['"]([^'"]+)['"]/;
const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Extract the APP_VERSION literal from version.generated.ts source (or null). */
export function extractAppVersion(genSrc) {
  const m = APP_VERSION_RE.exec(String(genSrc));
  return m ? m[1] : null;
}

/**
 * Strict consistency check. Returns an array of human-readable errors ([] = OK):
 *  - package.json#version === version.txt
 *  - version.generated.ts APP_VERSION === version.txt
 *  - CHANGELOG.md contains a `## [<version>]` section
 */
export function checkConsistency({ versionTxt, pkgVersion, genSrc, changelog }) {
  const ver = String(versionTxt).trim();
  const errs = [];
  if (String(pkgVersion).trim() !== ver) {
    errs.push(`package.json#version "${String(pkgVersion).trim()}" != version.txt "${ver}"`);
  }
  const gen = extractAppVersion(genSrc);
  if (gen !== ver) {
    errs.push(`version.generated.ts APP_VERSION "${gen}" != version.txt "${ver}"`);
  }
  if (!new RegExp(`^## \\[${escapeRe(ver)}\\]`, 'm').test(String(changelog))) {
    errs.push(`CHANGELOG.md has no "## [${ver}]" section`);
  }
  return errs;
}

function main() {
  const versionTxt = readFileSync(join(ROOT, 'version.txt'), 'utf8');
  const pkgVersion = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')).version;
  const genSrc = readFileSync(join(ROOT, 'apps/web/src/lib/version.generated.ts'), 'utf8');
  let changelog = '';
  try {
    changelog = readFileSync(join(ROOT, 'CHANGELOG.md'), 'utf8');
  } catch {
    /* missing file → the section check below reports it */
  }

  const errs = checkConsistency({ versionTxt, pkgVersion, genSrc, changelog });
  if (errs.length) {
    console.error(`verify-release: inconsistent release state:\n - ${errs.join('\n - ')}`);
    process.exit(1);
  }
  console.log(`verify-release: OK for v${versionTxt.trim()}`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main();
