// Minimal YAML frontmatter parser for the orchestration override block.
// Handles only the shape we accept under the `orchestration:` key:
//   ---
//   orchestration:
//     id: foo
//     tier: opus
//     complexity: high
//     fan_out: high
//     depends_on: [a, b]
//     owns: [services, repository]
//     skip: false
//   ---
// Anything more exotic (multi-line strings, anchors, deep nesting) is out of scope.

import { readFile } from 'node:fs/promises';

const FM_RE = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?/;

export async function readFrontmatter(path) {
  let text;
  try {
    text = await readFile(path, 'utf8');
  } catch {
    return null;
  }
  return parseFrontmatter(text);
}

export function parseFrontmatter(text) {
  const m = FM_RE.exec(text);
  if (!m) return null;
  return parseYamlSubset(m[1]);
}

function parseYamlSubset(src) {
  const lines = src.split(/\r?\n/);
  const root = {};
  const stack = [{ indent: -1, container: root }];

  for (const raw of lines) {
    if (!raw.trim() || raw.trim().startsWith('#')) continue;
    const indent = raw.match(/^(\s*)/)[1].length;
    const line = raw.slice(indent);

    while (stack.length > 1 && indent <= stack[stack.length - 1].indent) {
      stack.pop();
    }
    const parent = stack[stack.length - 1].container;

    const kv = /^([A-Za-z_][\w-]*)\s*:\s*(.*)$/.exec(line);
    if (!kv) continue;
    const [, key, rest] = kv;
    if (rest === '') {
      const child = {};
      parent[key] = child;
      stack.push({ indent, container: child });
    } else {
      parent[key] = parseScalarOrFlow(rest);
    }
  }
  return root;
}

function parseScalarOrFlow(raw) {
  const v = raw.trim();
  if (v === 'true') return true;
  if (v === 'false') return false;
  if (v === 'null' || v === '~' || v === '') return null;
  if (/^-?\d+$/.test(v)) return Number(v);
  if (/^-?\d+\.\d+$/.test(v)) return Number(v);
  if (v.startsWith('[') && v.endsWith(']')) {
    const inner = v.slice(1, -1).trim();
    if (!inner) return [];
    return inner.split(',').map((s) => parseScalarOrFlow(s));
  }
  if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) {
    return v.slice(1, -1);
  }
  return v;
}
