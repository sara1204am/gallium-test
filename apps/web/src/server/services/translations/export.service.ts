/**
 * Translations export service — Phase 2.
 *
 * Two responsibilities:
 *   1. `buildExport()` for the admin "Export" menu — single-language or ZIP,
 *      either DRAFT-aware (= current state for each lang/key) or PUBLISHED.
 *      Returns `{ data: Buffer, contentType, filename }` ready to stream.
 *   2. `writeMessagesFiles()` consumed by the post-publish BullMQ worker —
 *      writes `apps/web/messages/<lang>.json` from a version snapshot. Same
 *      nested-JSON reconstruction (via `unflattenKeys`) so both code paths
 *      stay in lockstep.
 */
import { writeFile, mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { zipSync, strToU8 } from 'fflate';
import type { PrismaClient } from '@prisma/client';
import type { RequestContext } from '@/server/http/context';
import { BadRequestError } from '@/server/http/errors';
import { unflattenKeys } from '@/lib/utils/unflatten-keys';

export type ExportStatus = 'draft' | 'published';
export type ExportFormat = 'single' | 'zip';

export interface BuildExportInput {
  status: ExportStatus;
  format: ExportFormat;
  lang?: string;
}

export interface BuiltExport {
  data: Buffer;
  contentType: string;
  filename: string;
}

/**
 * Reconstruct `{ [lang]: { [keyPath]: value } }` from the value table.
 * `status: 'published'` filters to PUBLISHED rows only — `'draft'` returns the
 * editor's current state (DRAFT where present, falling back to PUBLISHED so
 * untouched keys still ship). Empty values are dropped to keep
 * `messages/*.json` clean for next-intl.
 */
export async function buildFlatSnapshot(
  prisma: PrismaClient,
  status: ExportStatus,
): Promise<Record<string, Record<string, string>>> {
  const values = await prisma.translation_value.findMany({
    include: {
      key: { select: { keyPath: true } },
      language: { select: { code: true } },
    },
  });
  // For 'draft' mode, DRAFT shadows PUBLISHED for the same (key, lang).
  // For 'published' mode, ignore DRAFT entirely.
  const out: Record<string, Record<string, string>> = {};
  for (const v of values) {
    if (v.value === '') continue;
    if (status === 'published' && v.status !== 'PUBLISHED') continue;
    const lang = v.language.code;
    const path = v.key.keyPath;
    if (!out[lang]) out[lang] = {};
    if (status === 'draft' && v.status === 'PUBLISHED' && out[lang][path] !== undefined) {
      // DRAFT was already written first; keep it.
      continue;
    }
    out[lang][path] = v.value;
  }
  return out;
}

export class ExportService {
  constructor(private ctx: RequestContext) {}

  async buildExport(input: BuildExportInput): Promise<BuiltExport> {
    const snapshot = await buildFlatSnapshot(this.ctx.prisma, input.status);
    if (input.format === 'single') {
      const lang = input.lang ?? 'en';
      const flat = snapshot[lang] ?? {};
      const nested = unflattenKeys(flat);
      const body = JSON.stringify(nested, null, 2);
      return {
        data: Buffer.from(body, 'utf-8'),
        contentType: 'application/json; charset=utf-8',
        filename: `${lang}.json`,
      };
    }
    if (input.format === 'zip') {
      const files: Record<string, Uint8Array> = {};
      for (const [lang, flat] of Object.entries(snapshot)) {
        const nested = unflattenKeys(flat);
        files[`${lang}.json`] = strToU8(JSON.stringify(nested, null, 2));
      }
      const zipped = zipSync(files);
      return {
        data: Buffer.from(zipped),
        contentType: 'application/zip',
        filename: `translations-${input.status}-${todayStamp()}.zip`,
      };
    }
    throw new BadRequestError('invalid_export_format');
  }
}

/**
 * Worker-side writer. Takes a flat snapshot (the version row's `snapshotData`)
 * and writes one `<lang>.json` per locale in nested-JSON format. Idempotent —
 * re-running on the same snapshot is a no-op overwrite.
 */
export async function writeMessagesFiles(
  snapshot: Record<string, Record<string, string>>,
  messagesDir: string,
): Promise<{ langsWritten: string[] }> {
  await mkdir(messagesDir, { recursive: true });
  const written: string[] = [];
  for (const [lang, flat] of Object.entries(snapshot)) {
    const nested = unflattenKeys(flat);
    const path = join(messagesDir, `${lang}.json`);
    await writeFile(path, JSON.stringify(nested, null, 2), 'utf-8');
    written.push(lang);
  }
  return { langsWritten: written.sort() };
}

function todayStamp(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}${m}${day}`;
}
