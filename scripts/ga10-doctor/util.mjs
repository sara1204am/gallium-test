// Shared helpers for doctor checks.
import { readdir, readFile, stat } from 'node:fs/promises';
import { join, relative } from 'node:path';

/**
 * Recursively yield file paths under `root` matching `predicate`. Skips
 * common heavy directories (node_modules, .next, .git, dist) to keep
 * full-tree walks cheap.
 */
export async function* walk(root, predicate, skipDirs = new Set(['node_modules', '.next', '.git', 'dist', '.turbo', 'coverage'])) {
  let entries;
  try {
    entries = await readdir(root, { withFileTypes: true });
  } catch {
    return;
  }
  for (const e of entries) {
    if (skipDirs.has(e.name)) continue;
    const full = join(root, e.name);
    if (e.isDirectory()) {
      yield* walk(full, predicate, skipDirs);
    } else if (e.isFile() && predicate(full)) {
      yield full;
    }
  }
}

export async function readUtf8(path) {
  return readFile(path, 'utf8');
}

export function rel(root, path) {
  return relative(root, path);
}

export async function exists(path) {
  try { await stat(path); return true; } catch { return false; }
}

/** Find every line number in `text` whose content matches `re`. 1-indexed. */
export function findLines(text, re) {
  const out = [];
  const lines = text.split('\n');
  for (let i = 0; i < lines.length; i++) {
    if (re.test(lines[i])) out.push(i + 1);
  }
  return out;
}
