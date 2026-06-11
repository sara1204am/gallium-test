/**
 * Sync service — Phase 2 (reload from source).
 *
 * Non-destructive merge per requisitos §3.2:
 *   - new keys in `messages/*.json` → DRAFT
 *   - existing keys, unchanged values → no-op
 *   - existing keys, manually-edited values → keep edit (do NOT overwrite)
 *   - keys removed from `messages/*.json` → set `isOrphaned = true`
 *
 * The "manually-edited" detection works by comparing the DB value to the
 * latest PUBLISHED snapshot's value: if they differ, the user touched it.
 */
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { RequestContext } from '@/server/http/context';
import { BadRequestError } from '@/server/http/errors';
import * as valuesRepo from '@/server/repositories/translations/values.repo';
import * as historyRepo from '@/server/repositories/translations/history.repo';
import * as notificationsRepo from '@/server/repositories/translations/notifications.repo';
import * as versionsRepo from '@/server/repositories/translations/versions.repo';
import { flattenKeys, type NestedMessages } from '@/server/utils/flatten-keys';
import { KEY_PATH_REGEX, keyPathToCode } from './_helpers';

// `import.meta.url` resolves to apps/web/src/server/services/translations/sync.service.ts.
// Climb 4 levels → apps/web/ → /messages.
const __filename = fileURLToPath(import.meta.url);
const MESSAGES_DIR = join(dirname(__filename), '..', '..', '..', '..', 'messages');

export interface SyncSummary {
  newKeys: number;
  draftedValues: number;
  orphaned: number;
  unorphaned: number;
  skipped: number;
}

export class SyncService {
  constructor(private ctx: RequestContext) {}

  async reloadFromSource(): Promise<SyncSummary> {
    if (!existsSync(MESSAGES_DIR)) {
      throw new BadRequestError('messages_dir_not_found');
    }
    const files = readdirSync(MESSAGES_DIR).filter((f) => f.endsWith('.json'));
    if (files.length === 0) throw new BadRequestError('no_message_files');

    // Pre-read all source files.
    const perLang: Record<string, Record<string, string>> = {};
    for (const file of files) {
      const lang = basename(file, '.json');
      const raw = readFileSync(join(MESSAGES_DIR, file), 'utf-8');
      const parsed = JSON.parse(raw) as NestedMessages;
      perLang[lang] = flattenKeys(parsed);
    }
    const allKeyPaths = new Set<string>();
    for (const flat of Object.values(perLang)) {
      for (const k of Object.keys(flat)) {
        if (KEY_PATH_REGEX.test(k)) allKeyPaths.add(k);
      }
    }

    const langs = await this.ctx.prisma.translation_language.findMany();
    const langByCode = new Map(langs.map((l) => [l.code, l]));
    const currentPublished = await versionsRepo.getCurrentPublished(this.ctx.prisma);
    const lastPublishedSnap = (currentPublished?.snapshotData ?? {}) as Record<
      string,
      Record<string, string>
    >;

    const userId = this.ctx.user?.id ?? 'system';
    const summary: SyncSummary = {
      newKeys: 0,
      draftedValues: 0,
      orphaned: 0,
      unorphaned: 0,
      skipped: 0,
    };

    await this.ctx.prisma.$transaction(async (tx) => {
      for (const keyPath of allKeyPaths) {
        let key = await tx.translation_key.findUnique({ where: { keyPath } });
        if (!key) {
          key = await tx.translation_key.create({
            data: { keyPath, code: keyPathToCode(keyPath), isOrphaned: false },
          });
          summary.newKeys += 1;
        } else if (key.isOrphaned) {
          // Resurrected.
          await tx.translation_key.update({
            where: { id: key.id },
            data: { isOrphaned: false },
          });
          summary.unorphaned += 1;
        }
        for (const [code, flat] of Object.entries(perLang)) {
          const incoming = flat[keyPath];
          if (incoming === undefined) continue;
          const lang = langByCode.get(code);
          if (!lang) continue;
          const prior = await valuesRepo.getByKeyAndLang(tx, key.id, lang.id);
          const lastPublished = lastPublishedSnap[code]?.[keyPath];
          // Manually-edited detection: user changed it relative to last
          // PUBLISHED — preserve their edit.
          if (prior && lastPublished !== undefined && prior.value !== lastPublished) {
            summary.skipped += 1;
            continue;
          }
          if (prior && prior.value === incoming) continue;
          await valuesRepo.upsert(tx, key.id, lang.id, { value: incoming, status: 'DRAFT' });
          await historyRepo.create(tx, {
            keyId: key.id,
            languageId: lang.id,
            previousValue: prior?.value ?? null,
            newValue: incoming,
            changedBy: userId,
            changeType: 'IMPORT',
            metadata: { source: 'sync_from_messages' },
          });
          summary.draftedValues += 1;
        }
      }
      // Mark anything not present in the source as orphaned.
      const stillThere = await tx.translation_key.findMany({
        where: { keyPath: { in: Array.from(allKeyPaths) } },
        select: { id: true },
      });
      const stillThereIds = new Set(stillThere.map((k) => k.id));
      const allKeyRows = await tx.translation_key.findMany({
        select: { id: true, isOrphaned: true },
      });
      for (const k of allKeyRows) {
        if (!stillThereIds.has(k.id) && !k.isOrphaned) {
          await tx.translation_key.update({
            where: { id: k.id },
            data: { isOrphaned: true },
          });
          summary.orphaned += 1;
        }
      }
      if (summary.orphaned > 0) {
        await notificationsRepo.create(tx, {
          type: 'KEY_ORPHANED',
          message: `${summary.orphaned} key(s) marked orphaned after sync`,
          metadata: { count: summary.orphaned },
        });
      }
    });

    return summary;
  }
}
