// Extracts model names from `apps/web/prisma/schema.prisma`.
//
// Pure function: input is a string, output is a sorted array of model names.
// The validator cross-checks these against mentions in business-domain.md and
// business-tech-bridge.md to detect entities that have been added to the
// schema without an accompanying documentation update.

import { readFile } from 'node:fs/promises';

const MODEL_RE = /^model\s+([A-Za-z_][A-Za-z0-9_]*)\s*\{/gm;

export function parsePrismaModels(text) {
  const names = [];
  let m;
  while ((m = MODEL_RE.exec(text)) !== null) {
    names.push(m[1]);
  }
  return names.sort((a, b) => a.localeCompare(b));
}

export async function readPrismaModels(path) {
  const text = await readFile(path, 'utf8');
  return parsePrismaModels(text);
}
