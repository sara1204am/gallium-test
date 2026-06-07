// data-import-validate.job.ts
//
// Stage 1 of the unified import pipeline. Streams the uploaded file out of
// MinIO, re-parses it, and runs a thin parser→validator→mapper pipeline
// locally in the worker. The heavy logic still lives in
// apps/web/src/server/services/data-import-*.service.ts (mapping, AI
// auto-discovery, AI column suggestion) — the worker re-implements just the
// bits it needs to populate `data_import_row.fieldErrors` and
// `data_import_row.diffJson` and flip the batch's `validationStatus`.
//
// Order: PARENT rows first, then CHILD rows, so CHILD can reference parents
// created in the same batch.
//
// Concurrency is 1 because the validator is the longest-running stage and we
// want predictable progress + no duplicate validation of the same batch.
import { Worker, UnrecoverableError } from 'bullmq';
import type { Readable } from 'node:stream';
import { Prisma } from '@prisma/client';
import { parse as csvParse } from 'csv-parse';
import { createRequire } from 'node:module';
import { redis } from '../redis';
import { prisma } from '../prisma';
import { hub } from '../ws/hub';
import { logger } from '../logger';
import { getFile } from '../storage';
import type { ImportFieldDef } from '@ga10/shared/schemas/import-registry';
import { IMPORTABLE_MODELS } from '@ga10/shared/schemas/import-registry';

const require = createRequire(import.meta.url);
// eslint-disable-next-line @typescript-eslint/no-var-requires
const ExcelJSMod = require('exceljs') as { Workbook: new () => ExcelJSWorkbookLike };

interface ExcelJSWorkbookLike {
  xlsx: { read(stream: Readable, options?: unknown): Promise<{ worksheets: ReadonlyArray<ExcelJSWorksheetLike> }> };
}
interface ExcelJSWorksheetLike {
  eachRow(opts: { includeEmpty: boolean }, cb: (row: { values: ReadonlyArray<unknown> }, n: number) => void): void;
}

const SYSTEM_USER = 'system:data-import-validate';

export interface DataImportValidateJobData {
  batchId: string;
  userId: string;
}

interface RowErrors {
  [field: string]: string;
}

function convertValue(
  raw: string,
  type: ImportFieldDef['type'],
): { ok: true; value: unknown } | { ok: false; error: string } {
  const trimmed = raw.trim();
  if (!trimmed) return { ok: true, value: undefined };

  switch (type) {
    case 'number': {
      const n = Number(trimmed);
      if (Number.isNaN(n)) return { ok: false, error: 'not_a_number' };
      return { ok: true, value: n };
    }
    case 'date': {
      const d = new Date(trimmed);
      if (Number.isNaN(d.getTime())) return { ok: false, error: 'invalid_date' };
      return { ok: true, value: d };
    }
    case 'boolean': {
      const lower = trimmed.toLowerCase();
      if (['true', '1', 'yes', 'y'].includes(lower)) return { ok: true, value: true };
      if (['false', '0', 'no', 'n'].includes(lower)) return { ok: true, value: false };
      return { ok: false, error: 'not_a_boolean' };
    }
    default:
      return { ok: true, value: trimmed };
  }
}

const EXCLUDED_FIELDS = new Set([
  'id', 'createdAt', 'updatedAt', 'password', 'softDelete',
  'version', 'lastSyncedAt', 'objectField', 'photo',
  'verificationToken', 'verificationTokenExpiresAt',
  'emailVerified', 'profileImage',
  'passwordChangedAt', 'passkeyRecoveryCodesHash', 'passkeyRecoveryGeneratedAt',
  'firstLoginCompletedAt', 'geocodedAt', 'geocodingProvider',
  'latitude', 'longitude', 'gravatarHash',
  'aiMonthlyLimitUsd', 'gpsCoordinates', 'hours',
  'teacherCt',
]);

const PRISMA_TYPE_MAP: Record<string, ImportFieldDef['type']> = {
  String: 'string',
  Int: 'number',
  Float: 'number',
  Boolean: 'boolean',
  DateTime: 'date',
};

function discoverFields(entityType: string): ImportFieldDef[] {
  const { Prisma: PrismaNS } = require('@prisma/client') as { Prisma: typeof Prisma };
  const model = PrismaNS.dmmf.datamodel.models.find((m) => m.name === entityType);
  if (!model) return [];

  const unique = new Set<string>();
  for (const idx of model.uniqueIndexes ?? []) {
    for (const f of (idx as { fields: ReadonlyArray<string> }).fields) unique.add(f);
  }

  const result: ImportFieldDef[] = [];
  for (const field of model.fields) {
    if (field.kind !== 'scalar' || field.isId) continue;
    if (EXCLUDED_FIELDS.has(field.name)) continue;
    const type = PRISMA_TYPE_MAP[field.type] ?? 'string';
    result.push({
      name: field.name,
      label: field.name
        .replace(/([A-Z])/g, ' $1')
        .replace(/^./, (s) => s.toUpperCase())
        .replace(/Ct\b/g, '')
        .trim(),
      type,
      required: field.isRequired && !field.hasDefaultValue,
      unique: unique.has(field.name),
    });
  }
  return result;
}

function detectFormat(fileKey: string): 'csv' | 'xlsx' {
  const lower = fileKey.toLowerCase();
  if (lower.endsWith('.xlsx') || lower.endsWith('.xls')) return 'xlsx';
  return 'csv';
}

async function readXlsxRows(stream: Readable): Promise<Array<Record<string, string>>> {
  // exceljs's xlsx.read buffers the entire stream internally. For typical
  // import files (≤10MB) this is fine; the request-time parser in apps/web
  // already enforces a 10MB cap, so we never balloon here.
  const workbook = new ExcelJSMod.Workbook();
  const parsed = await workbook.xlsx.read(stream);
  const first = parsed.worksheets[0];
  if (!first) return [];

  const rows: Array<Record<string, string>> = [];
  let header: string[] | null = null;
  first.eachRow({ includeEmpty: false }, (row) => {
    const values = row.values as ReadonlyArray<unknown>;
    // exceljs rows are 1-indexed; values[0] is the row number.
    const cells = values.slice(1);
    if (!header) {
      header = cells.map((c) => (c == null ? '' : String(c)));
      return;
    }
    if (!header) return;
    const obj: Record<string, string> = {};
    for (let i = 0; i < header.length; i++) {
      const key = header[i] ?? '';
      if (!key) continue;
      const cell = cells[i];
      obj[key] = cell == null ? '' : String(cell);
    }
    rows.push(obj);
  });
  return rows;
}

async function readCsvRows(stream: Readable): Promise<Array<Record<string, string>>> {
  const rows: Array<Record<string, string>> = [];
  const parser = csvParse({
    columns: true,
    bom: true,
    skip_empty_lines: true,
    trim: true,
    relax_column_count: true,
  });
  stream.pipe(parser);
  for await (const record of parser) {
    rows.push(record as Record<string, string>);
  }
  return rows;
}

function mapRowToEntity(
  rawData: Record<string, string>,
  mapping: Record<string, string>,
  fields: ImportFieldDef[],
): { data: Record<string, unknown>; errors: RowErrors } {
  const data: Record<string, unknown> = { updatedAt: Date.now() };
  const errors: RowErrors = {};

  for (const field of fields) {
    const sourceCol = mapping[field.name];
    if (!sourceCol) {
      if (field.required) errors[field.name] = 'required';
      continue;
    }
    const raw = rawData[sourceCol];
    const strVal = raw == null ? '' : String(raw).trim();
    if (!strVal) {
      if (field.required) errors[field.name] = 'required';
      continue;
    }
    const res = convertValue(strVal, field.type);
    if (!res.ok) {
      errors[field.name] = res.error;
      continue;
    }
    data[field.name] = res.value;
  }
  return { data, errors };
}

async function readFileRows(
  fileKey: string | null,
  fallbackName: string,
): Promise<Array<Record<string, string>>> {
  const key = fileKey ?? fallbackName;
  if (!key) return [];
  const stream = await getFile(key);
  const format = detectFormat(key);
  return format === 'xlsx' ? readXlsxRows(stream) : readCsvRows(stream);
}

function applyErrors(
  errors: RowErrors,
): Prisma.InputJsonValue | typeof Prisma.JsonNull {
  return Object.keys(errors).length > 0
    ? (errors as unknown as Prisma.InputJsonValue)
    : Prisma.JsonNull;
}

export const dataImportValidateWorker = new Worker<DataImportValidateJobData>(
  'data-import-validate',
  async (job) => {
    const { batchId, userId } = job.data;

    await job.updateProgress(2);
    hub.emit(`user:${userId}`, 'job:progress', {
      jobId: job.id,
      queue: 'data-import-validate',
      progress: 2,
    });

    const batch = await prisma.data_import_batch.findUnique({
      where: { id: batchId },
      include: {
        rows: { orderBy: [{ level: 'asc' }, { rowIndex: 'asc' }] },
      },
    });
    if (!batch) throw new UnrecoverableError(`batch_not_found:${batchId}`);

    const entityType = batch.entityType;
    if (!IMPORTABLE_MODELS.includes(entityType)) {
      throw new UnrecoverableError(`unsupported_entity:${entityType}`);
    }

    const fields = discoverFields(entityType);
    const mapping = (batch.mapping ?? {}) as Record<string, string>;
    const childFields = batch.childEntityType ? discoverFields(batch.childEntityType) : fields;

    const parentRows = batch.rows.filter((r) => r.level === 'PARENT');
    const childRows = batch.rows.filter((r) => r.level === 'CHILD');

    let parentParsed: Array<Record<string, string>> = [];
    let childParsed: Array<Record<string, string>> = [];
    try {
      parentParsed = await readFileRows(batch.fileKeyParent, batch.fileName);
    } catch (err: unknown) {
      const code = (err as { name?: string; Code?: string }).name ?? (err as { Code?: string }).Code;
      if (code === 'NoSuchKey') {
        throw new UnrecoverableError(`file_not_found:${batch.fileKeyParent ?? batch.fileName}`);
      }
      throw err;
    }

    if (batch.level === 'MULTI' && batch.childEntityType) {
      try {
        childParsed = await readFileRows(batch.fileKeyChild, batch.fileName);
      } catch (err: unknown) {
        const code = (err as { name?: string; Code?: string }).name ?? (err as { Code?: string }).Code;
        if (code === 'NoSuchKey') {
          throw new UnrecoverableError(`child_file_not_found:${batch.fileKeyChild ?? batch.fileName}`);
        }
        throw err;
      }
    }

    const aggregateErrors: Array<{ rowIndex: number; errors: RowErrors }> = [];
    const total = batch.rows.length;
    let processed = 0;

    // PARENT pass
    for (let i = 0; i < parentRows.length; i++) {
      const row = parentRows[i];
      if (!row) continue;
      const parsed = parentParsed[i] ?? {};
      const { errors } = mapRowToEntity(parsed, mapping, fields);
      const hasErrors = Object.keys(errors).length > 0;
      await prisma.data_import_row.update({
        where: { id: row.id },
        data: {
          rawData: parsed as unknown as Prisma.InputJsonValue,
          fieldErrors: applyErrors(errors),
          status: hasErrors ? 'INVALID' : 'VALIDATED',
        },
      });
      if (hasErrors) {
        aggregateErrors.push({ rowIndex: row.rowIndex, errors });
      }
      processed++;
      if (i % 25 === 0) {
        const pct = Math.round(5 + (processed / Math.max(1, total)) * 70);
        await job.updateProgress(pct);
        hub.emit(`user:${userId}`, 'job:progress', {
          jobId: job.id,
          queue: 'data-import-validate',
          progress: pct,
        });
      }
    }

    // CHILD pass
    for (let i = 0; i < childRows.length; i++) {
      const row = childRows[i];
      if (!row) continue;
      const parsed = childParsed[i] ?? {};
      const { errors } = mapRowToEntity(parsed, mapping, childFields);
      if (batch.parentKeyColumn) {
        const v = parsed[batch.parentKeyColumn];
        if (v == null || String(v).trim() === '') {
          errors[batch.parentKeyColumn] = 'parent_key_missing';
        }
      }
      const hasErrors = Object.keys(errors).length > 0;
      await prisma.data_import_row.update({
        where: { id: row.id },
        data: {
          rawData: parsed as unknown as Prisma.InputJsonValue,
          fieldErrors: applyErrors(errors),
          status: hasErrors ? 'INVALID' : 'VALIDATED',
        },
      });
      if (hasErrors) {
        aggregateErrors.push({ rowIndex: row.rowIndex, errors });
      }
      processed++;
      if (i % 25 === 0) {
        const pct = Math.round(5 + (processed / Math.max(1, total)) * 70);
        await job.updateProgress(pct);
        hub.emit(`user:${userId}`, 'job:progress', {
          jobId: job.id,
          queue: 'data-import-validate',
          progress: pct,
        });
      }
    }

    await job.updateProgress(90);

    const validationStatus = aggregateErrors.length === 0 ? 'VALIDATED' : 'FAILED';
    await prisma.data_import_batch.update({
      where: { id: batchId },
      data: {
        validationStatus,
        validationErrors: aggregateErrors.length > 0
          ? (aggregateErrors as unknown as Prisma.InputJsonValue)
          : Prisma.JsonNull,
        updatedAt: Date.now(),
      },
    });

    // Mirror into entity_audit_log for traceability.
    await prisma.entity_audit_log.create({
      data: {
        model: 'data_import_batch',
        entityId: batchId,
        operation: 'update',
        userId: SYSTEM_USER,
        importBatchId: batchId,
        diffJson: { validationStatus, errorCount: aggregateErrors.length } as Prisma.InputJsonValue,
      },
    });

    await job.updateProgress(100);
    hub.emit(`user:${userId}`, 'job:done', {
      jobId: job.id,
      queue: 'data-import-validate',
      result: { batchId, validationStatus, errorCount: aggregateErrors.length, total },
    });

    logger.info(
      { jobId: job.id, batchId, validationStatus, errorCount: aggregateErrors.length, total },
      'data-import-validate: done',
    );
  },
  { connection: redis, concurrency: 1 },
);

dataImportValidateWorker.on('failed', (job, err) => {
  logger.error({ err, jobId: job?.id, data: job?.data }, 'data-import-validate: job failed');
  if (!job?.data) return;
  const { userId } = job.data;
  hub.emit(`user:${userId}`, 'job:failed', {
    jobId: job.id,
    queue: 'data-import-validate',
    error: err instanceof Error ? err.message : String(err),
  });
});
