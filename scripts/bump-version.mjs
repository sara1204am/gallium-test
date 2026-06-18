#!/usr/bin/env node
// Bump the platform version. Single source of truth: root `version.txt` (semver).
// Mirrors the new version into root `package.json#version`.
//
//   node scripts/bump-version.mjs [patch|minor|major]   (default: patch)
//
// Used by:
//   - CI auto-bump on merge to master (.github/workflows/deploy.yml, step "write")
//   - manual local bumps: pnpm release:{patch|minor|major}
//
// Aborts (exit 1) if version.txt is missing or not strict semver — so a corrupt
// value fails the deploy instead of propagating an invalid version to the build
// artifact. No external dependencies (no `semver` npm).

import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const VERSION_FILE = join(ROOT, 'version.txt');
const PKG_FILE = join(ROOT, 'package.json');

const SEMVER = /^(\d+)\.(\d+)\.(\d+)$/;
const VALID = new Set(['patch', 'minor', 'major']);

function fail(msg) {
  console.error(`bump-version: ${msg}`);
  process.exit(1);
}

const kind = (process.argv[2] ?? 'patch').toLowerCase();
if (!VALID.has(kind)) fail(`unknown bump kind "${kind}" (expected patch|minor|major)`);

let current;
try {
  current = readFileSync(VERSION_FILE, 'utf8').trim();
} catch {
  fail(`cannot read ${VERSION_FILE} — seed it with an initial semver (e.g. 0.1.0)`);
}

const m = SEMVER.exec(current);
if (!m) fail(`version.txt is not strict semver: "${current}"`);

let [major, minor, patch] = [Number(m[1]), Number(m[2]), Number(m[3])];
if (kind === 'major') {
  major += 1;
  minor = 0;
  patch = 0;
} else if (kind === 'minor') {
  minor += 1;
  patch = 0;
} else {
  patch += 1;
}
const next = `${major}.${minor}.${patch}`;

// version.txt — keep a trailing newline (POSIX-friendly, matches the seed).
writeFileSync(VERSION_FILE, `${next}\n`);

// package.json — preserve formatting/indentation (2 spaces + trailing newline).
const pkgRaw = readFileSync(PKG_FILE, 'utf8');
const pkg = JSON.parse(pkgRaw);
pkg.version = next;
writeFileSync(PKG_FILE, `${JSON.stringify(pkg, null, 2)}\n`);

console.log(next);
