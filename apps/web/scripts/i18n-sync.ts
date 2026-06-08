#!/usr/bin/env tsx
/**
 * Two-mode i18n sync utility for the Translation Manager.
 *
 *   --from-source  (default, legacy)
 *     Reads `en.json` as authoritative and propagates any missing keys to
 *     every other locale file under `apps/web/messages/`, marking the new
 *     entries with a `[TODO]` prefix. Pre-Translation-Manager behavior.
 *
 *   --export
 *     Reads the latest `translation_version` with `status = PUBLISHED` from
 *     the DB, reconstructs nested JSON per language from its `snapshotData`,
 *     and writes the result to `apps/web/messages/<lang>.json`. Used by the
 *     post-publish worker job to make next-intl pick up new strings.
 *
 * Usage:
 *   pnpm --filter @ga10/web exec tsx scripts/i18n-sync.ts             # --from-source
 *   pnpm --filter @ga10/web exec tsx scripts/i18n-sync.ts --export
 */
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { flattenKeys, type NestedMessages } from '../src/lib/utils/flatten-keys';
import { unflattenKeys } from '../src/lib/utils/unflatten-keys';

const MESSAGES_DIR = resolve(import.meta.dirname, '../messages');
const SOURCE_LOCALE = 'en';

function readJson(path: string): NestedMessages {
  return JSON.parse(readFileSync(path, 'utf-8')) as NestedMessages;
}

function writeJson(path: string, data: NestedMessages): void {
  writeFileSync(path, `${JSON.stringify(data, null, 2)}\n`);
}

// ─── Mode 1: from-source ────────────────────────────────────────────────────

function setNested(obj: NestedMessages, path: string[], value: string): void {
  const [head, ...rest] = path;
  if (!head) return;
  if (rest.length === 0) {
    obj[head] = value;
    return;
  }
  const existing = obj[head];
  if (!existing || typeof existing === 'string' || Array.isArray(existing)) {
    const created: NestedMessages = {};
    obj[head] = created;
    setNested(created, rest, value);
    return;
  }
  setNested(existing, rest, value);
}

function runFromSource(): void {
  const sourceFile = join(MESSAGES_DIR, `${SOURCE_LOCALE}.json`);
  const source = readJson(sourceFile);
  const sourceFlat = flattenKeys(source);

  const localeFiles = readdirSync(MESSAGES_DIR).filter(
    (f) => f.endsWith('.json') && f !== `${SOURCE_LOCALE}.json`,
  );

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
        missing += 1;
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
}

// ─── Mode 2: export from DB ─────────────────────────────────────────────────

async function runExport(): Promise<void> {
  // Imported lazily so `--from-source` (the default) does not require a DB.
  const { PrismaClient } = await import('@prisma/client');
  const prisma = new PrismaClient();
  try {
    const latest = await prisma.translation_version.findFirst({
      where: { status: 'PUBLISHED' },
      orderBy: { publishedAt: 'desc' },
      select: { id: true, versionNumber: true, label: true, snapshotData: true },
    });
    if (!latest) {
      console.log('No PUBLISHED version found. Nothing to export.');
      return;
    }
    const snapshot = latest.snapshotData as unknown as
      | Record<string, Record<string, string>>
      | null;
    if (!snapshot || typeof snapshot !== 'object') {
      console.log('Latest version has empty snapshotData. Nothing to export.');
      return;
    }

    console.log(
      `→ Exporting version #${latest.versionNumber} (${latest.label ?? 'no label'}) ` +
        `→ ${Object.keys(snapshot).length} locale(s)`,
    );

    for (const [lang, flat] of Object.entries(snapshot)) {
      const nested = unflattenKeys(flat);
      const outPath = join(MESSAGES_DIR, `${lang}.json`);
      writeJson(outPath, nested);
      console.log(`  ✓ ${lang}.json (${Object.keys(flat).length} keys)`);
    }
    console.log('\n✓ Export complete.');
  } finally {
    await prisma.$disconnect();
  }
}

// ─── Entry point ────────────────────────────────────────────────────────────

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  if (args.includes('--export')) {
    await runExport();
  } else {
    runFromSource();
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
