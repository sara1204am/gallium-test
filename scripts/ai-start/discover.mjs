// Component discovery (RF-02). Scans the filesystem for AI components based on
// the configured sources. New components are picked up automatically on the next
// run with no script changes. Node stdlib only.

import { readFile, readdir } from 'node:fs/promises';
import { resolve, dirname, basename, join } from 'node:path';

/**
 * Parse a minimal YAML frontmatter block (top-level `key: value` pairs only)
 * from the start of a Markdown file. Returns a flat string map.
 */
function parseFrontmatter(text) {
  const out = {};
  const match = /^---\s*\n([\s\S]*?)\n---/.exec(text);
  if (!match) return out;
  for (const line of match[1].split('\n')) {
    const m = /^([A-Za-z0-9_-]+)\s*:\s*(.*)$/.exec(line);
    if (!m) continue;
    let value = m[2].trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    out[m[1]] = value;
  }
  return out;
}

/** Resolve a dotted / [index] path (e.g. "responsibilities[0]", "frontmatter.description"). */
function resolvePath(ctx, expr) {
  if (!expr) return '';
  let current = ctx;
  for (const token of expr.split('.')) {
    const m = /^([^[]+)(?:\[(\d+)\])?$/.exec(token);
    if (!m || current == null) return '';
    current = current[m[1]];
    if (m[2] !== undefined && current != null) current = current[Number(m[2])];
  }
  return current == null ? '' : String(current);
}

/**
 * Expand a glob whose only wildcard is a single `*` matching one path segment,
 * e.g. ".claude/skills/*\/SKILL.md". Returns absolute file paths that exist.
 */
async function expandGlob(rootDir, pattern) {
  const segments = pattern.split('/');
  let bases = [rootDir];
  for (const segment of segments) {
    const next = [];
    for (const base of bases) {
      if (segment === '*') {
        let entries;
        try {
          entries = await readdir(base, { withFileTypes: true });
        } catch {
          continue;
        }
        for (const entry of entries) {
          if (entry.isDirectory()) next.push(join(base, entry.name));
        }
      } else {
        next.push(join(base, segment));
      }
    }
    bases = next;
  }
  // `bases` now points at candidate files; keep those that read successfully later.
  return bases;
}

async function discoverGlob(rootDir, entry) {
  const files = await expandGlob(rootDir, entry.source.pattern);
  const components = [];
  for (const filePath of files) {
    const id = basename(dirname(filePath));
    const source = filePath.startsWith(rootDir + '/')
      ? filePath.slice(rootDir.length + 1)
      : filePath;
    let raw = '';
    let frontmatter = {};
    try {
      raw = await readFile(filePath, 'utf8');
      frontmatter = parseFrontmatter(raw);
    } catch {
      // Unreadable file: still emit so the validator can flag it.
    }
    const description = resolvePath({ frontmatter }, entry.descriptionFrom);
    components.push({ id, type: entry.type, source, description, raw });
  }
  return components;
}

function selectAgents(agents, select) {
  if (select === 'depends_on.nonEmpty') {
    return agents.filter((a) => Array.isArray(a.depends_on) && a.depends_on.length > 0);
  }
  // Default: depends_on.empty
  return agents.filter((a) => !Array.isArray(a.depends_on) || a.depends_on.length === 0);
}

async function discoverManifest(rootDir, entry) {
  const manifestPath = resolve(rootDir, entry.source.path);
  let manifest;
  try {
    manifest = JSON.parse(await readFile(manifestPath, 'utf8'));
  } catch {
    return [];
  }
  const agents = Array.isArray(manifest.agents) ? manifest.agents : [];
  return selectAgents(agents, entry.source.select).map((agent) => {
    const ctx = { ...agent };
    let description = resolvePath(ctx, entry.descriptionFrom);
    if (!description) description = agent.rationale || '';
    return {
      id: agent.id,
      type: entry.type,
      source: entry.source.path,
      description,
      raw: JSON.stringify(agent),
    };
  });
}

/**
 * Discover all components declared by the config.
 * @param {string} rootDir
 * @param {{componentTypes: Array<{type:string, source:object, descriptionFrom:string}>}} config
 * @returns {Promise<Array<{id,type,source,description,raw}>>}
 */
export async function discover(rootDir, config) {
  const all = [];
  for (const entry of config.componentTypes) {
    let found = [];
    try {
      if (entry.source.kind === 'glob') {
        found = await discoverGlob(rootDir, entry);
      } else if (entry.source.kind === 'manifest') {
        found = await discoverManifest(rootDir, entry);
      }
    } catch {
      found = [];
    }
    found.sort((a, b) => a.id.localeCompare(b.id));
    all.push(...found);
  }
  return all;
}
