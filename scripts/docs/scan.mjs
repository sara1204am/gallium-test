// Walks the workspace and collects everything needed by render.mjs and
// validate.mjs:
//
//   - Every `AGENTS.md` in the repo (path + first prose line).
//   - Top-level subdirectories under the tracked roots (apps/web/src,
//     apps/worker/src, packages).
//   - All `.claude/rules/*.md` (title + paths globs).
//   - All `.claude/skills/*/SKILL.md` (description frontmatter).
//   - Prisma model names from `apps/web/prisma/schema.prisma`.
//   - ADR headers from `docs/project-intelligence/decisions-log.md`.
//
// Pure walk: no overrides applied here. The renderer is responsible for
// reconciling scan output with manifest overrides.

import { readdir, stat, readFile } from 'node:fs/promises';
import { join, relative, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parsePrismaModels } from './parse-prisma.mjs';
import { parseAdrLog } from './parse-adr.mjs';

const __filename = fileURLToPath(import.meta.url);
export const ROOT = join(dirname(__filename), '..', '..');

const SKIP_DIRS = new Set([
  'node_modules', '.next', '.git', 'dist', '.turbo', 'coverage',
  '.biome', '.storybook', '.agents', '.claude',
]);

const TRACKED_ROOTS = [
  'apps/web/src',
  'apps/worker/src',
  'packages',
];

async function exists(p) {
  try { await stat(p); return true; } catch { return false; }
}

async function* walk(dir) {
  let entries;
  try { entries = await readdir(dir, { withFileTypes: true }); }
  catch { return; }
  for (const e of entries) {
    if (SKIP_DIRS.has(e.name)) continue;
    const full = join(dir, e.name);
    if (e.isDirectory()) yield* walk(full);
    else if (e.isFile()) yield full;
  }
}

function stripFrontmatter(text) {
  const m = text.match(/^---\r?\n[\s\S]*?\r?\n---\r?\n?/);
  return m ? text.slice(m[0].length) : text;
}

export function firstProseLine(text) {
  const body = stripFrontmatter(text);
  for (const raw of body.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    if (line.startsWith('#')) continue;
    if (line.startsWith('<!--')) continue;
    return line;
  }
  return '';
}

export function firstHeading(text) {
  const body = stripFrontmatter(text);
  for (const raw of body.split(/\r?\n/)) {
    const line = raw.trim();
    if (line.startsWith('# ')) return line.slice(2).trim();
  }
  return '';
}

const PATHS_FRONTMATTER_RE = /^---\r?\n([\s\S]*?)\r?\n---/;

export function parseRulePaths(text) {
  const m = text.match(PATHS_FRONTMATTER_RE);
  if (!m) return [];
  const fm = m[1];
  const lines = fm.split(/\r?\n/);
  const paths = [];
  let inPaths = false;
  for (const raw of lines) {
    if (/^paths\s*:/.test(raw)) { inPaths = true; continue; }
    if (inPaths) {
      const m2 = raw.match(/^\s*-\s*["']?([^"'\r\n]+)["']?\s*$/);
      if (m2) {
        paths.push(m2[1]);
      } else if (/^\S/.test(raw)) {
        // Hit another top-level key — stop.
        break;
      }
    }
  }
  return paths;
}

const DESCRIPTION_RE = /^description\s*:\s*(.+?)\s*$/m;

export function parseSkillDescription(text) {
  const m = text.match(PATHS_FRONTMATTER_RE);
  if (!m) return '';
  const fm = m[1];
  const d = fm.match(DESCRIPTION_RE);
  return d ? d[1].replace(/^["']|["']$/g, '') : '';
}

async function collectAgentsMd(root) {
  const out = [];
  for await (const f of walk(root)) {
    if (!f.endsWith('AGENTS.md')) continue;
    const rel = relative(root, f);
    if (rel.startsWith('docs/')) continue; // docs/AGENTS.md, if ever, is meta
    let text;
    try { text = await readFile(f, 'utf8'); } catch { continue; }
    out.push({
      path: rel,
      heading: firstHeading(text),
      firstLine: firstProseLine(text),
    });
  }
  return out.sort((a, b) => a.path.localeCompare(b.path));
}

async function collectTopLevelDirs(root, base) {
  const abs = join(root, base);
  if (!(await exists(abs))) return [];
  let entries;
  try { entries = await readdir(abs, { withFileTypes: true }); } catch { return []; }
  return entries
    .filter((e) => e.isDirectory() && !SKIP_DIRS.has(e.name))
    .map((e) => `${base}/${e.name}`)
    .sort();
}

async function collectRules(root) {
  const dir = join(root, '.claude/rules');
  if (!(await exists(dir))) return [];
  const entries = await readdir(dir);
  const rules = [];
  for (const name of entries.filter((n) => n.endsWith('.md')).sort()) {
    const text = await readFile(join(dir, name), 'utf8');
    rules.push({
      name: name.replace(/\.md$/, ''),
      heading: firstHeading(text),
      paths: parseRulePaths(text),
    });
  }
  return rules;
}

async function collectSkills(root) {
  const dir = join(root, '.claude/skills');
  if (!(await exists(dir))) return [];
  const entries = await readdir(dir, { withFileTypes: true });
  const skills = [];
  for (const e of entries.filter((x) => x.isDirectory()).sort((a, b) => a.name.localeCompare(b.name))) {
    const skillFile = join(dir, e.name, 'SKILL.md');
    if (!(await exists(skillFile))) continue;
    const text = await readFile(skillFile, 'utf8');
    skills.push({
      name: e.name,
      description: parseSkillDescription(text),
    });
  }
  return skills;
}

export async function scan({ root = ROOT } = {}) {
  const agentsMdFiles = await collectAgentsMd(root);

  const topLevelDirs = {};
  for (const r of TRACKED_ROOTS) {
    topLevelDirs[r] = await collectTopLevelDirs(root, r);
  }

  const rules = await collectRules(root);
  const skills = await collectSkills(root);

  const schemaPath = join(root, 'apps/web/prisma/schema.prisma');
  let prismaModels = [];
  if (await exists(schemaPath)) {
    prismaModels = parsePrismaModels(await readFile(schemaPath, 'utf8'));
  }

  const adrPath = join(root, 'docs/project-intelligence/decisions-log.md');
  let adrs = [];
  let adrErrors = [];
  if (await exists(adrPath)) {
    const parsed = parseAdrLog(await readFile(adrPath, 'utf8'));
    adrs = parsed.adrs;
    adrErrors = parsed.errors;
  }

  return {
    agentsMdFiles,
    topLevelDirs,
    rules,
    skills,
    prismaModels,
    adrs,
    adrErrors,
    generated_at: new Date().toISOString().slice(0, 10),
  };
}

// CLI: `node scripts/docs/scan.mjs [--json]`
if (import.meta.url === `file://${process.argv[1]}`) {
  const json = process.argv.includes('--json');
  const result = await scan();
  if (json) {
    process.stdout.write(JSON.stringify(result, null, 2) + '\n');
  } else {
    const { agentsMdFiles, rules, skills, prismaModels, adrs } = result;
    process.stdout.write(
      `Found ${agentsMdFiles.length} AGENTS.md, ${rules.length} rules, ` +
      `${skills.length} skills, ${prismaModels.length} prisma models, ` +
      `${adrs.length} ADRs.\n`,
    );
  }
}
