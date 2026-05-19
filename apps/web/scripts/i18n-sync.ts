#!/usr/bin/env tsx
// Syncs missing translation keys from en.json to all other locale files.
// Missing keys are inserted with a [TODO] prefix so translators know what to fill.
// Run via: pnpm i18n:sync
import { readFileSync, writeFileSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';

const MESSAGES_DIR = resolve(import.meta.dirname, '../messages');
const SOURCE_LOCALE = 'en';

type JsonTree = { [k: string]: string | JsonTree };

function flattenKeys(obj: JsonTree, prefix = ''): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(obj)) {
    const key = prefix ? `${prefix}.${k}` : k;
    if (typeof v === 'string') {
      out[key] = v;
    } else {
      Object.assign(out, flattenKeys(v, key));
    }
  }
  return out;
}

function setNested(obj: JsonTree, path: string[], value: string): void {
  const [head, ...rest] = path;
  if (!head) return;
  if (rest.length === 0) {
    obj[head] = value;
    return;
  }
  if (typeof obj[head] !== 'object') obj[head] = {};
  setNested(obj[head] as JsonTree, rest, value);
}

function readJson(path: string): JsonTree {
  return JSON.parse(readFileSync(path, 'utf-8')) as JsonTree;
}

function writeJson(path: string, data: JsonTree): void {
  writeFileSync(path, `${JSON.stringify(data, null, 2)}\n`);
}

const sourceFile = join(MESSAGES_DIR, `${SOURCE_LOCALE}.json`);
const source = readJson(sourceFile);
const sourceFlat = flattenKeys(source);

const localeFiles = readdirSync(MESSAGES_DIR)
  .filter((f) => f.endsWith('.json') && f !== `${SOURCE_LOCALE}.json`);

let totalMissing = 0;

for (const file of localeFiles) {
  const locale = file.replace('.json', '');
  const path = join(MESSAGES_DIR, file);
  const target = readJson(path);
  const targetFlat = flattenKeys(target);

  let missing = 0;
  for (const [key, value] of Object.entries(sourceFlat)) {
    if (!targetFlat[key]) {
      setNested(target, key.split('.'), `[TODO] ${value}`);
      missing++;
    }
  }

  if (missing > 0) {
    writeJson(path, target);
    console.log(`${locale}: added ${missing} missing key(s)`);
    totalMissing += missing;
  } else {
    console.log(`${locale}: up to date`);
  }
}

console.log(`\nDone. Total missing keys added: ${totalMissing}`);
