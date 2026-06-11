/**
 * Import service — Phase 2.
 *
 * Two steps:
 *  - `analyze()` — parses uploaded JSON files (one per language), flattens
 *    them, diffs against the current DB. Returns counts + a sample of new /
 *    modified / unchanged keys for the `ImportWizard` Step 2.
 *  - `apply()` — writes the chosen rows as DRAFT, appends IMPORT history,
 *    drops an IMPORT_COMPLETE notification.
 *
 * FR-AI-02 (semantic duplicates) is Phase 3 — for now we return an empty
 * `possibleDuplicates` array so the UI placeholder section renders.
 */
import type { RequestContext } from '@/server/http/context';
import { BadRequestError } from '@/server/http/errors';
import * as historyRepo from '@/server/repositories/translations/history.repo';
import * as valuesRepo from '@/server/repositories/translations/values.repo';
import * as notificationsRepo from '@/server/repositories/translations/notifications.repo';
import { flattenKeys, type NestedMessages } from '@/server/utils/flatten-keys';
import { KEY_PATH_REGEX, keyPathToCode } from './_helpers';

export interface ImportFilePayload {
  lang: string;
  json: NestedMessages;
}

export interface ImportSampleRow {
  keyPath: string;
  lang: string;
  current: string | null;
  incoming: string;
}

export interface ImportAnalysis {
  files: Array<{ lang: string; total: number }>;
  newKeys: ImportSampleRow[];
  modified: ImportSampleRow[];
  unchanged: number;
  possibleDuplicates: ImportSampleRow[]; // Filled by Phase 3.
}

export interface ApplyImportInput {
  files: ImportFilePayload[];
  apply: {
    newKeys: boolean;
    modified: boolean;
  };
}

export class ImportService {
  constructor(private ctx: RequestContext) {}

  async analyze(files: ImportFilePayload[]): Promise<ImportAnalysis> {
    if (files.length === 0) throw new BadRequestError('no_files_uploaded');
    const langs = await this.ctx.prisma.translation_language.findMany();
    const langByCode = new Map(langs.map((l) => [l.code, l]));

    // Build incoming flat shape: { lang -> keyPath -> value }
    const incoming: Record<string, Record<string, string>> = {};
    for (const f of files) {
      if (!langByCode.has(f.lang)) {
        // Reject unknown languages up front — user must add the language first.
        throw new BadRequestError(`unknown_language:${f.lang}`);
      }
      incoming[f.lang] = flattenKeys(f.json);
    }

    const currentValues = await this.ctx.prisma.translation_value.findMany({
      include: {
        key: { select: { keyPath: true } },
        language: { select: { code: true } },
      },
    });
    const currentLookup = new Map<string, string>();
    for (const v of currentValues) {
      currentLookup.set(`${v.language.code}|${v.key.keyPath}`, v.value);
    }
    const existingKeys = await this.ctx.prisma.translation_key.findMany({
      select: { keyPath: true },
    });
    const existingKeyPaths = new Set(existingKeys.map((k) => k.keyPath));

    const newKeys: ImportSampleRow[] = [];
    const modified: ImportSampleRow[] = [];
    let unchanged = 0;
    const newKeyPaths = new Set<string>();

    for (const [lang, flat] of Object.entries(incoming)) {
      for (const [keyPath, incomingValue] of Object.entries(flat)) {
        if (!KEY_PATH_REGEX.test(keyPath)) continue;
        const lookupKey = `${lang}|${keyPath}`;
        const current = currentLookup.get(lookupKey);
        if (!existingKeyPaths.has(keyPath)) {
          newKeyPaths.add(keyPath);
          if (newKeys.length < 50) {
            newKeys.push({ keyPath, lang, current: null, incoming: incomingValue });
          }
          continue;
        }
        if (current === undefined) {
          // Key exists, but no value for this lang yet → counts as modification.
          if (modified.length < 50) {
            modified.push({ keyPath, lang, current: null, incoming: incomingValue });
          }
        } else if (current === incomingValue) {
          unchanged += 1;
        } else if (modified.length < 50) {
          modified.push({ keyPath, lang, current, incoming: incomingValue });
        } else {
          // overflow — counted only in the modified sample size cap
        }
      }
    }

    return {
      files: files.map((f) => ({
        lang: f.lang,
        total: Object.keys(incoming[f.lang] ?? {}).length,
      })),
      newKeys,
      modified,
      unchanged,
      possibleDuplicates: [],
    };
  }

  async apply(input: ApplyImportInput): Promise<{ keysCreated: number; valuesWritten: number }> {
    const userId = this.ctx.user?.id ?? 'system';
    const langs = await this.ctx.prisma.translation_language.findMany();
    const langByCode = new Map(langs.map((l) => [l.code, l]));
    let keysCreated = 0;
    let valuesWritten = 0;

    // Pre-flatten everything.
    const incoming: Record<string, Record<string, string>> = {};
    for (const f of input.files) {
      if (!langByCode.has(f.lang)) continue;
      incoming[f.lang] = flattenKeys(f.json);
    }

    // Union of keyPaths across all langs.
    const allKeyPaths = new Set<string>();
    for (const flat of Object.values(incoming)) {
      for (const k of Object.keys(flat)) {
        if (KEY_PATH_REGEX.test(k)) allKeyPaths.add(k);
      }
    }

    await this.ctx.prisma.$transaction(async (tx) => {
      for (const keyPath of allKeyPaths) {
        let key = await tx.translation_key.findUnique({ where: { keyPath } });
        const isNew = !key;
        if (isNew) {
          if (!input.apply.newKeys) continue;
          key = await tx.translation_key.create({
            data: {
              keyPath,
              code: keyPathToCode(keyPath),
              isOrphaned: false,
            },
          });
          keysCreated += 1;
        }
        for (const [code, flat] of Object.entries(incoming)) {
          const value = flat[keyPath];
          if (value === undefined) continue;
          const lang = langByCode.get(code);
          if (!lang || !key) continue;
          const prior = await valuesRepo.getByKeyAndLang(tx, key.id, lang.id);
          if (!isNew && !input.apply.modified && prior && prior.value !== value) continue;
          if (prior && prior.value === value) continue;
          await valuesRepo.upsert(tx, key.id, lang.id, { value, status: 'DRAFT' });
          await historyRepo.create(tx, {
            keyId: key.id,
            languageId: lang.id,
            previousValue: prior?.value ?? null,
            newValue: value,
            changedBy: userId,
            changeType: 'IMPORT',
          });
          valuesWritten += 1;
        }
      }
      await notificationsRepo.create(tx, {
        type: 'IMPORT_COMPLETE',
        message: `Imported ${keysCreated} new keys + ${valuesWritten} value updates`,
        metadata: { keysCreated, valuesWritten },
      });
    });

    return { keysCreated, valuesWritten };
  }
}
