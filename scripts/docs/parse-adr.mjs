// Extracts ADR entries from `docs/project-intelligence/decisions-log.md`.
//
// Each ADR is a section starting with `## ADR-NNN: <title>` followed by
// metadata lines like `**Date:** ...`, `**Status:** ...`. The format is
// described in `docs/README_FOR_HUMANS.md`.
//
// Pure functions: input is a string, output is `{ adrs[], errors[] }`. The
// renderer turns `adrs` into the table in `adr-index.md`; the validator
// reports anything in `errors` as a drift failure.

import { readFile } from 'node:fs/promises';

const HEADER_RE = /^##\s+ADR-(\d{3,4}):\s+(.+?)\s*$/gm;
const DATE_RE = /^\*\*Date:\*\*\s+(.+?)\s*$/m;
const STATUS_RE = /^\*\*Status:\*\*\s+(.+?)\s*$/m;

export function parseAdrLog(text) {
  const adrs = [];
  const errors = [];
  const headers = [...text.matchAll(HEADER_RE)];

  for (let i = 0; i < headers.length; i++) {
    const match = headers[i];
    const number = match[1];
    const title = match[2];
    const start = match.index + match[0].length;
    const end = i + 1 < headers.length ? headers[i + 1].index : text.length;
    const body = text.slice(start, end);

    const dateMatch = body.match(DATE_RE);
    const statusMatch = body.match(STATUS_RE);

    if (!dateMatch) {
      errors.push(`ADR-${number} (${title}) is missing **Date:** metadata`);
    }
    if (!statusMatch) {
      errors.push(`ADR-${number} (${title}) is missing **Status:** metadata`);
    }

    adrs.push({
      number,
      title,
      date: dateMatch ? dateMatch[1] : '?',
      status: statusMatch ? statusMatch[1] : '?',
    });
  }

  return { adrs, errors };
}

export async function readAdrLog(path) {
  const text = await readFile(path, 'utf8');
  return parseAdrLog(text);
}
