// Validates the project-intelligence docs against the actual state of the
// codebase. Runs in both `generate` and `--check` modes. Failures here are
// non-blocking for `generate` (logged + summarised) but DO cause `--check`
// to exit non-zero.
//
// Validations:
//   1. Every relative `[txt](path)` link inside `docs/**/*.md` resolves.
//   2. Every Prisma model is mentioned at least once in either
//      `business-domain.md` or `business-tech-bridge.md`.
//   3. Every top-level subdir of the tracked roots appears in `navigation.md`.
//   4. ADR entries in `decisions-log.md` have valid metadata (Date, Status).
//   5. Bounded-context headings in `business-domain.md` contain at least one
//      backticked identifier (entity name).
//
// Manifest can whitelist false positives for (2) and (3).

import { readFile, stat } from 'node:fs/promises';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ROOT } from './scan.mjs';

const __filename = fileURLToPath(import.meta.url);
const HERE = dirname(__filename);

const DOCS_FILES = [
  'docs/INDEX.md',
  'docs/README_FOR_HUMANS.md',
  'docs/project-intelligence/business-domain.md',
  'docs/project-intelligence/business-tech-bridge.md',
  'docs/project-intelligence/technical-domain.md',
  'docs/project-intelligence/decisions-log.md',
  'docs/project-intelligence/adr-index.md',
  'docs/project-intelligence/navigation.md',
];

async function exists(p) {
  try { await stat(p); return true; } catch { return false; }
}

const LINK_RE = /\[[^\]]+\]\(([^)]+)\)/g;

function isRelativeMdLink(href) {
  if (/^[a-z][a-z0-9+.-]*:/i.test(href)) return false; // http(s):, mailto:, etc.
  if (href.startsWith('#')) return false;
  return true;
}

export async function validateLinks(root = ROOT, files = DOCS_FILES) {
  const errors = [];
  for (const rel of files) {
    const abs = join(root, rel);
    if (!(await exists(abs))) {
      errors.push(`missing doc file: ${rel}`);
      continue;
    }
    const text = await readFile(abs, 'utf8');
    const dir = dirname(abs);
    let m;
    while ((m = LINK_RE.exec(text)) !== null) {
      const href = m[1].split('#')[0].trim();
      if (!href) continue;
      if (!isRelativeMdLink(href)) continue;
      const target = resolve(dir, href);
      if (!(await exists(target))) {
        errors.push(`${rel}: broken link → ${href}`);
      }
    }
  }
  return errors;
}

export async function validatePrismaModels(scan, manifest) {
  const ignored = new Set(manifest.ignored_prisma_models ?? []);
  const docs = [
    'docs/project-intelligence/business-domain.md',
    'docs/project-intelligence/business-tech-bridge.md',
  ];
  let combined = '';
  for (const rel of docs) {
    try { combined += await readFile(join(ROOT, rel), 'utf8'); }
    catch {}
  }
  const errors = [];
  for (const model of scan.prismaModels) {
    if (ignored.has(model)) continue;
    // Match the model name as a whole identifier (word boundary).
    const re = new RegExp(`\\b${model}\\b`);
    if (!re.test(combined)) {
      errors.push(
        `Prisma model \`${model}\` is not mentioned in business-domain.md or business-tech-bridge.md.\n` +
        `    Add it to the relevant bounded context, or whitelist via manifest.ignored_prisma_models.`,
      );
    }
  }
  return errors;
}

export async function validateTopLevelDirs(scan, manifest) {
  const ignored = new Set(manifest.ignored_top_level_dirs ?? []);
  let navigationText = '';
  try {
    navigationText = await readFile(
      join(ROOT, 'docs/project-intelligence/navigation.md'),
      'utf8',
    );
  } catch {}
  const errors = [];
  for (const [, dirs] of Object.entries(scan.topLevelDirs)) {
    for (const d of dirs) {
      if (ignored.has(d)) continue;
      // Look for the directory name with trailing slash, OR the last segment alone.
      const segment = d.split('/').pop();
      const re = new RegExp(`\\b${segment}/`);
      if (!re.test(navigationText)) {
        errors.push(
          `Directory \`${d}\` is not mentioned in navigation.md.\n` +
          `    Add it to the appropriate tree, or whitelist via manifest.ignored_top_level_dirs.`,
        );
      }
    }
  }
  return errors;
}

export function validateAdrConsistency(scan) {
  return scan.adrErrors.slice();
}

export async function validateBoundedContexts(root = ROOT) {
  const path = join(root, 'docs/project-intelligence/business-domain.md');
  if (!(await exists(path))) return [];
  const text = await readFile(path, 'utf8');
  // Find ### N. <name> sections under "Bounded contexts"
  const sectionRe = /^###\s+\d+\.\s+(.+?)\s*$/gm;
  const headers = [...text.matchAll(sectionRe)];
  const errors = [];
  for (let i = 0; i < headers.length; i++) {
    const start = headers[i].index + headers[i][0].length;
    const end = i + 1 < headers.length ? headers[i + 1].index : text.length;
    const body = text.slice(start, end);
    if (!/`[^`]+`/.test(body)) {
      errors.push(`Bounded context "${headers[i][1]}" has no backticked entities listed.`);
    }
  }
  return errors;
}

export async function loadManifest() {
  const path = join(HERE, 'manifest.json');
  const text = await readFile(path, 'utf8');
  return JSON.parse(text);
}

export async function validateAll(scan) {
  const manifest = await loadManifest();
  const errors = [];
  errors.push(...await validateLinks());
  errors.push(...await validatePrismaModels(scan, manifest));
  errors.push(...await validateTopLevelDirs(scan, manifest));
  errors.push(...validateAdrConsistency(scan));
  errors.push(...await validateBoundedContexts());
  return errors;
}
