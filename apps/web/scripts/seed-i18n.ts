/**
 * Translation Manager bootstrap — Phase 1.
 *
 * Idempotent: if `translation_module_settings.bootstrapCompleted` is already
 * `true`, this script exits without writing. Otherwise it:
 *
 *   1. Reads every `apps/web/messages/<lang>.json` file.
 *   2. Creates one `translation_language` per file (isBase = code === 'en').
 *   3. Creates one `translation_key` per unique flat dot-keyPath across all
 *      files. `code` = uppercased snake_case mirror of `keyPath`.
 *   4. Creates one `translation_value` per (key, lang) pair with
 *      `status = PUBLISHED`, `isAiGenerated = false`.
 *   5. Creates a `translation_version` (#1, label "Initial import",
 *      status PUBLISHED, sync COMPLETED) whose `snapshotData` is
 *      `{ [lang]: { [keyPath]: value } }`.
 *   6. Inserts one `translation_change` per (key, lang) with type IMPORT.
 *   7. Inserts a single IMPORT_COMPLETE notification summarizing counts.
 *   8. Sets `translation_module_settings.bootstrapCompleted = true`.
 *
 * Wrapped in a single transaction. Console-logs progress.
 *
 * Usage: pnpm --filter @ga10/web tsx scripts/seed-i18n.ts
 */
import { PrismaClient } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { flattenKeys, type NestedMessages } from '../src/lib/utils/flatten-keys';

const prisma = new PrismaClient();
const __dirname = dirname(fileURLToPath(import.meta.url));
const MESSAGES_DIR = join(__dirname, '../messages');

// Pretty-name + flag emoji lookup for known locale codes. Unknown codes fall
// back to `{ name: code.toUpperCase(), flag: null }`.
const LANG_META: Record<string, { name: string; flag: string }> = {
  en: { name: 'English',    flag: '🇬🇧' },
  es: { name: 'Spanish',    flag: '🇪🇸' },
  fr: { name: 'French',     flag: '🇫🇷' },
  de: { name: 'German',     flag: '🇩🇪' },
  it: { name: 'Italian',    flag: '🇮🇹' },
  pt: { name: 'Portuguese', flag: '🇵🇹' },
  ar: { name: 'Arabic',     flag: '🇸🇦' },
};

function keyPathToCode(keyPath: string): string {
  return keyPath.toUpperCase().replace(/[.-]/g, '_');
}

async function main(): Promise<void> {
  const settings = await prisma.translation_module_settings.findUnique({
    where: { id: 'singleton' },
  });
  if (!settings) {
    throw new Error(
      'Missing translation_module_settings singleton row — apply the ' +
        'translation_manager_rebuild migration first.',
    );
  }
  if (settings.bootstrapCompleted) {
    console.log('✓ Bootstrap already completed — exiting no-op.');
    return;
  }

  console.log('→ Reading message files from', MESSAGES_DIR);
  const files = readdirSync(MESSAGES_DIR)
    .filter((f) => f.endsWith('.json'))
    .sort();
  if (files.length === 0) {
    throw new Error(`No .json files found in ${MESSAGES_DIR}`);
  }

  // Pre-read all locale files into memory so we know the union of keys before
  // writing anything. This way `translation_key` rows are created exactly once
  // each, and the version snapshot is one consistent JSON blob.
  const perLang: Record<string, Record<string, string>> = {};
  const allKeyPaths = new Set<string>();
  for (const file of files) {
    const lang = basename(file, '.json');
    const raw = readFileSync(join(MESSAGES_DIR, file), 'utf8');
    const tree = JSON.parse(raw) as NestedMessages;
    const flat = flattenKeys(tree);
    perLang[lang] = flat;
    for (const key of Object.keys(flat)) allKeyPaths.add(key);
    console.log(`  ${file}: ${Object.keys(flat).length} keys`);
  }

  const langCodes = Object.keys(perLang);
  console.log(
    `→ ${langCodes.length} locale(s), ${allKeyPaths.size} unique key(s) total`,
  );

  await prisma.$transaction(
    async (tx) => {
      // 1. Languages.
      const langRowByCode: Record<string, { id: string }> = {};
      for (const code of langCodes) {
        const meta = LANG_META[code];
        const created = await tx.translation_language.create({
          data: {
            id: randomUUID(),
            code,
            name: meta?.name ?? code.toUpperCase(),
            flag: meta?.flag ?? null,
            isBase: code === 'en',
            isActive: true,
          },
          select: { id: true },
        });
        langRowByCode[code] = created;
      }
      console.log(`  ✓ ${langCodes.length} translation_language rows`);

      // 2. Keys (one per unique keyPath).
      const keyRowByPath: Record<string, { id: string }> = {};
      const keyPathsSorted = [...allKeyPaths].sort();
      for (const keyPath of keyPathsSorted) {
        const created = await tx.translation_key.create({
          data: {
            id: randomUUID(),
            keyPath,
            code: keyPathToCode(keyPath),
            isShared: false,
            isOrphaned: false,
          },
          select: { id: true },
        });
        keyRowByPath[keyPath] = created;
      }
      console.log(`  ✓ ${keyPathsSorted.length} translation_key rows`);

      // 3. Values (one per (key, lang) where the lang actually has the key).
      let valueCount = 0;
      const valueData: Array<{
        id: string;
        keyId: string;
        languageId: string;
        value: string;
      }> = [];
      for (const code of langCodes) {
        const langRow = langRowByCode[code];
        const flat = perLang[code];
        if (!langRow || !flat) continue;
        for (const [keyPath, value] of Object.entries(flat)) {
          const keyRow = keyRowByPath[keyPath];
          if (!keyRow) continue;
          valueData.push({
            id: randomUUID(),
            keyId: keyRow.id,
            languageId: langRow.id,
            value,
          });
          valueCount += 1;
        }
      }
      await tx.translation_value.createMany({
        data: valueData.map((v) => ({
          ...v,
          status: 'PUBLISHED' as const,
          isAiGenerated: false,
        })),
      });
      console.log(`  ✓ ${valueCount} translation_value rows (PUBLISHED)`);

      // 4. Version #1 — full snapshot.
      const versionId = randomUUID();
      await tx.translation_version.create({
        data: {
          id: versionId,
          label: 'Initial import',
          status: 'PUBLISHED',
          publishedAt: new Date(),
          publishedBy: 'system',
          snapshotData: perLang,
          syncStatus: 'COMPLETED',
        },
      });
      console.log(`  ✓ 1 translation_version row (#1, PUBLISHED)`);

      // 5. Change history — one IMPORT row per (key, lang).
      const changeRows: Array<{
        id: string;
        keyId: string;
        languageId: string;
        previousValue: null;
        newValue: string;
        changedBy: string;
        changeType: 'IMPORT';
        versionId: string;
      }> = [];
      for (const code of langCodes) {
        const langRow = langRowByCode[code];
        const flat = perLang[code];
        if (!langRow || !flat) continue;
        for (const [keyPath, value] of Object.entries(flat)) {
          const keyRow = keyRowByPath[keyPath];
          if (!keyRow) continue;
          changeRows.push({
            id: randomUUID(),
            keyId: keyRow.id,
            languageId: langRow.id,
            previousValue: null,
            newValue: value,
            changedBy: 'system',
            changeType: 'IMPORT',
            versionId,
          });
        }
      }
      // createMany is the bulk path; the union here can be in the thousands.
      await tx.translation_change.createMany({ data: changeRows });
      console.log(`  ✓ ${changeRows.length} translation_change rows (IMPORT)`);

      // 6. Notification.
      await tx.translation_notification.create({
        data: {
          id: randomUUID(),
          type: 'IMPORT_COMPLETE',
          message:
            `Imported ${keyPathsSorted.length} keys across ${langCodes.length} ` +
            `languages (${valueCount} values) into the Translation Manager.`,
          metadata: {
            keys: keyPathsSorted.length,
            languages: langCodes,
            values: valueCount,
            versionId,
          },
        },
      });
      console.log('  ✓ 1 translation_notification (IMPORT_COMPLETE)');

      // 7. Flip bootstrap flag.
      await tx.translation_module_settings.update({
        where: { id: 'singleton' },
        data: { bootstrapCompleted: true },
      });
      console.log('  ✓ bootstrapCompleted = true');
    },
    { timeout: 120_000 },
  );

  console.log('\n✓ Translation Manager bootstrap complete.');
}

main()
  .catch((e) => {
    console.error('✗ Bootstrap failed:', e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
