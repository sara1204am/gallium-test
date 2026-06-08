/**
 * Translation Manager bootstrap service — Phase 4.
 *
 * Pure (DB-only) reusable implementation of the bootstrap process that
 * mirrors `apps/web/scripts/seed-i18n.ts`. The script remains for CLI use; this
 * service is what the Settings "Re-run bootstrap" button calls.
 *
 * The Settings rerun flow flips `bootstrapCompleted = false` before invoking
 * us (in the route handler) and we reset/repopulate the module tables in one
 * transaction. We intentionally never touch the messages/*.json files — that
 * stays a job for the publish-sync worker.
 */
import 'server-only';
import { randomUUID } from 'node:crypto';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { PrismaClient } from '@prisma/client';
import { flattenKeys, type NestedMessages } from '@/lib/utils/flatten-keys';

// Resolve relative to apps/web/ since the script convention puts messages
// adjacent to the web app root.
const __filename = fileURLToPath(import.meta.url);
// apps/web/src/server/services/translations/bootstrap.service.ts
//          → apps/web/messages (5 levels up + /messages).
const DEFAULT_MESSAGES_DIR = join(dirname(__filename), '..', '..', '..', '..', 'messages');

const LANG_META: Record<string, { name: string; flag: string }> = {
  en: { name: 'English', flag: '🇬🇧' },
  es: { name: 'Spanish', flag: '🇪🇸' },
  fr: { name: 'French', flag: '🇫🇷' },
  de: { name: 'German', flag: '🇩🇪' },
  it: { name: 'Italian', flag: '🇮🇹' },
  pt: { name: 'Portuguese', flag: '🇵🇹' },
  ar: { name: 'Arabic', flag: '🇸🇦' },
};

function keyPathToCode(keyPath: string): string {
  return keyPath.toUpperCase().replace(/[.-]/g, '_');
}

export interface RunBootstrapResult {
  languages: number;
  keys: number;
  values: number;
  versionId: string;
  reset: boolean;
}

export interface RunBootstrapOptions {
  /** Override the messages directory (defaults to apps/web/messages). */
  messagesDir?: string;
  /** If true, deletes pre-existing translation_* rows before re-importing. */
  reset?: boolean;
  /** User id stamping the IMPORT changes (defaults to "system"). */
  userId?: string;
}

/**
 * Run the bootstrap. Idempotent when `reset = false` (returns no-op if
 * `bootstrapCompleted` already true). When `reset = true`, wipes existing
 * translation data and re-imports from disk.
 */
export async function runBootstrap(
  prisma: PrismaClient,
  options: RunBootstrapOptions = {},
): Promise<RunBootstrapResult> {
  const messagesDir = options.messagesDir ?? DEFAULT_MESSAGES_DIR;
  const userId = options.userId ?? 'system';
  const reset = options.reset ?? false;

  if (!existsSync(messagesDir)) {
    throw new Error(`messages_dir_missing:${messagesDir}`);
  }

  const settings = await prisma.translation_module_settings.findUnique({
    where: { id: 'singleton' },
  });
  if (!settings) {
    throw new Error('settings_singleton_missing');
  }
  if (settings.bootstrapCompleted && !reset) {
    return { languages: 0, keys: 0, values: 0, versionId: '', reset: false };
  }

  // Read every messages/<lang>.json into memory first so DB writes are
  // performed inside one transaction.
  const files = readdirSync(messagesDir)
    .filter((f) => f.endsWith('.json'))
    .sort();
  if (files.length === 0) {
    throw new Error('no_message_files_found');
  }
  const perLang: Record<string, Record<string, string>> = {};
  const allKeyPaths = new Set<string>();
  for (const file of files) {
    const lang = basename(file, '.json');
    const raw = readFileSync(join(messagesDir, file), 'utf8');
    const tree = JSON.parse(raw) as NestedMessages;
    const flat = flattenKeys(tree);
    perLang[lang] = flat;
    for (const key of Object.keys(flat)) allKeyPaths.add(key);
  }
  const langCodes = Object.keys(perLang);

  let versionId = '';
  let valueCount = 0;

  await prisma.$transaction(
    async (tx) => {
      if (reset) {
        // Wipe in FK-safe order. Glossary rows reference languages, so they
        // must die first. Notifications/reports stay (they're history).
        await tx.glossary_translation.deleteMany({});
        await tx.translation_change.deleteMany({});
        await tx.translation_value.deleteMany({});
        await tx.translation_version.deleteMany({});
        await tx.translation_key.deleteMany({});
        await tx.translation_language.deleteMany({});
      }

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
          valueData.push({ id: randomUUID(), keyId: keyRow.id, languageId: langRow.id, value });
          valueCount += 1;
        }
      }
      await tx.translation_value.createMany({
        data: valueData.map((v) => ({ ...v, status: 'PUBLISHED' as const, isAiGenerated: false })),
      });

      versionId = randomUUID();
      await tx.translation_version.create({
        data: {
          id: versionId,
          label: reset ? 'Bootstrap re-import' : 'Initial import',
          status: 'PUBLISHED',
          publishedAt: new Date(),
          publishedBy: userId,
          snapshotData: perLang,
          syncStatus: 'COMPLETED',
        },
      });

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
            changedBy: userId,
            changeType: 'IMPORT',
            versionId,
          });
        }
      }
      await tx.translation_change.createMany({ data: changeRows });

      await tx.translation_notification.create({
        data: {
          id: randomUUID(),
          type: 'IMPORT_COMPLETE',
          message:
            `${reset ? 'Re-bootstrapped' : 'Imported'} ${keyPathsSorted.length} keys across ${langCodes.length} ` +
            `languages (${valueCount} values).`,
          metadata: {
            keys: keyPathsSorted.length,
            languages: langCodes,
            values: valueCount,
            versionId,
            reset,
          },
        },
      });

      await tx.translation_module_settings.update({
        where: { id: 'singleton' },
        data: { bootstrapCompleted: true },
      });
    },
    { timeout: 120_000 },
  );

  return {
    languages: langCodes.length,
    keys: allKeyPaths.size,
    values: valueCount,
    versionId,
    reset,
  };
}
