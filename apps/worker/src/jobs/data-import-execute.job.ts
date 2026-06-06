// data-import-execute.job.ts
//
// Stage 2 of the unified import pipeline. Walks the batch in row order
// (PARENT first, then CHILD), performs CREATE or UPDATE per row, and writes
// the per-row entity_audit_log + entity_version_log entries. For UPDATE rows
// the pre-image snapshot goes to entity_version_log with importBatchId set,
// so a future rollback can restore the previous state.
//
// CHILD rows resolve their FK against the parent table using one of three
// strategies (byId | bySlug | byCode). When a parent is missing or the
// strategy can't find it, the row is marked FAILED and execution continues.
//
// Concurrency is 2 so a slow batch doesn't starve single-row interactive
// imports — but the per-row throughput is still gated by the 100-row
// Promise.all batching inside.
import { Worker, Queue, UnrecoverableError } from 'bullmq';
import { Prisma } from '@prisma/client';
import { redis } from '../redis';
import { prisma } from '../prisma';
import { hub } from '../ws/hub';
import { logger } from '../logger';
import type { ImportFieldDef } from '@ga10/shared/schemas/import-registry';
import { IMPORTABLE_MODELS } from '@ga10/shared/schemas/import-registry';

// Worker-local Queue mirror for cross-app producers — the @/ path alias
// doesn't resolve in the worker, so we instantiate the notification queue
// here instead of importing from apps/web/src/server/queues.
const notificationQueue = new Queue('notification', { connection: redis });

const SYSTEM_USER = 'system:data-import-execute';
const ROW_BATCH_SIZE = 100;

export interface DataImportExecuteJobData {
  batchId: string;
  userId: string;
}

type FkLookup = 'byId' | 'bySlug' | 'byCode';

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

interface FieldInfo {
  name: string;
  type: ImportFieldDef['type'];
}

function discoverFieldInfo(entityType: string): FieldInfo[] {
  const { Prisma: PrismaNS } = require('@prisma/client') as { Prisma: typeof Prisma };
  const model = PrismaNS.dmmf.datamodel.models.find((m) => m.name === entityType);
  if (!model) return [];

  const result: FieldInfo[] = [];
  for (const field of model.fields) {
    if (field.kind !== 'scalar' || field.isId) continue;
    if (EXCLUDED_FIELDS.has(field.name)) continue;
    result.push({
      name: field.name,
      type: PRISMA_TYPE_MAP[field.type] ?? 'string',
    });
  }
  return result;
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

function mapRowToEntity(
  rawData: Record<string, unknown>,
  mapping: Record<string, string>,
  fields: FieldInfo[],
): { data: Record<string, unknown>; errors: Record<string, string> } {
  const data: Record<string, unknown> = { updatedAt: Date.now() };
  const errors: Record<string, string> = {};

  for (const field of fields) {
    const sourceCol = mapping[field.name];
    if (!sourceCol) continue;
    const raw = rawData[sourceCol];
    if (raw == null) continue;
    const strVal = String(raw).trim();
    if (!strVal) continue;
    const res = convertValue(strVal, field.type);
    if (!res.ok) {
      errors[field.name] = res.error;
      continue;
    }
    data[field.name] = res.value;
  }
  return { data, errors };
}

interface PrismaModelClient {
  findUnique(args: { where: Record<string, unknown> }): Promise<Record<string, unknown> | null>;
  create(args: { data: Record<string, unknown> }): Promise<{ id: string }>;
  update(args: { where: { id: string }; data: Record<string, unknown> }): Promise<{ id: string }>;
}

function resolveModel(entityType: string): PrismaModelClient {
  const model = (prisma as unknown as Record<string, PrismaModelClient | undefined>)[entityType];
  if (!model || typeof model.findUnique !== 'function') {
    throw new UnrecoverableError(`unknown_entity:${entityType}`);
  }
  return model;
}

async function resolveParentId(
  parentEntityType: string,
  lookup: FkLookup | null | undefined,
  keyValue: string,
): Promise<string | null> {
  const fieldByStrategy: Record<FkLookup, string> = {
    byId: 'id',
    bySlug: 'slug',
    byCode: 'code',
  };
  const strategy: FkLookup = lookup ?? 'byId';
  if (!(strategy in fieldByStrategy)) {
    return null;
  }
  const field = fieldByStrategy[strategy];
  const model = (prisma as unknown as Record<string, PrismaModelClient | undefined>)[parentEntityType];
  if (!model || typeof model.findUnique !== 'function') {
    return null;
  }
  const found = await model.findUnique({ where: { [field]: keyValue } });
  return found?.['id'] != null ? String(found['id']) : null;
}

async function executeOne(
  batch: { id: string; entityType: string; upsertKey: string | null },
  row: {
    id: string;
    rowIndex: number;
    level: string;
    parentRowId: string | null;
    rawData: Prisma.JsonValue;
  },
  parentIdsByRow: Map<string, string>,
  childBatch: { entityType: string; mapping: Record<string, string>; fkColumn: string; fkLookup: FkLookup; parentKeyColumn: string | null } | null,
  childFields: FieldInfo[],
  parentFields: FieldInfo[],
  parentMapping: Record<string, string>,
  parentUpsertKey: string | null,
): Promise<{ status: 'DONE' | 'FAILED'; operation: 'CREATE' | 'UPDATE'; entityId: string | null; error: string | null }> {
  const rawData = (row.rawData ?? {}) as Record<string, unknown>;

  if (row.level === 'PARENT' || !childBatch) {
    const fields = row.level === 'PARENT' ? parentFields : childFields;
    const mapping = row.level === 'PARENT' ? parentMapping : childBatch?.mapping ?? parentMapping;
    const entityType = row.level === 'PARENT' ? batch.entityType : childBatch?.entityType ?? batch.entityType;
    const { data, errors } = mapRowToEntity(rawData, mapping, fields);
    if (Object.keys(errors).length > 0) {
      return { status: 'FAILED', operation: 'CREATE', entityId: null, error: `field_errors:${JSON.stringify(errors)}` };
    }
    return runCreateOrUpdate(entityType, batch.id, row.id, data, parentUpsertKey);
  }

  // CHILD: resolve parent FK, then create/update child
  if (!childBatch) {
    return { status: 'FAILED', operation: 'CREATE', entityId: null, error: 'missing_child_batch_meta' };
  }
  const parentRowId = row.parentRowId;
  let parentId: string | null = null;
  if (parentRowId) {
    parentId = parentIdsByRow.get(parentRowId) ?? null;
  }
  if (!parentId && childBatch.parentKeyColumn) {
    const keyVal = rawData[childBatch.parentKeyColumn];
    if (keyVal != null && String(keyVal).trim() !== '') {
      parentId = await resolveParentId(batch.entityType, childBatch.fkLookup, String(keyVal).trim());
    }
  }
  if (!parentId) {
    return { status: 'FAILED', operation: 'CREATE', entityId: null, error: 'parent_not_resolved' };
  }

  const { data, errors } = mapRowToEntity(rawData, childBatch.mapping, childFields);
  if (Object.keys(errors).length > 0) {
    return { status: 'FAILED', operation: 'CREATE', entityId: null, error: `field_errors:${JSON.stringify(errors)}` };
  }
  data[childBatch.fkColumn] = parentId;
  return runCreateOrUpdate(childBatch.entityType, batch.id, row.id, data, null);
}

async function runCreateOrUpdate(
  entityType: string,
  importBatchId: string,
  rowId: string,
  data: Record<string, unknown>,
  upsertKey: string | null,
): Promise<{ status: 'DONE' | 'FAILED'; operation: 'CREATE' | 'UPDATE'; entityId: string | null; error: string | null }> {
  if (!IMPORTABLE_MODELS.includes(entityType)) {
    return { status: 'FAILED', operation: 'CREATE', entityId: null, error: `unsupported_entity:${entityType}` };
  }
  const model = resolveModel(entityType);
  try {
    if (upsertKey && data[upsertKey] != null) {
      const existing = await model.findUnique({ where: { [upsertKey]: data[upsertKey] } });
      if (existing) {
        // Pre-image snapshot BEFORE the update — rollback reads these.
        await prisma.entity_version_log.create({
          data: {
            entityType,
            entityId: String(existing['id']),
            version: Number(existing['version'] ?? 0),
            snapshot: existing as unknown as Prisma.InputJsonValue,
            importBatchId,
          },
        });
        const updated = await model.update({ where: { id: String(existing['id']) }, data });
        return { status: 'DONE', operation: 'UPDATE', entityId: String(updated.id), error: null };
      }
    }
    const created = await model.create({ data });
    return { status: 'DONE', operation: 'CREATE', entityId: String(created.id), error: null };
  } catch (err: unknown) {
    return {
      status: 'FAILED',
      operation: 'CREATE',
      entityId: null,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

export const dataImportExecuteWorker = new Worker<DataImportExecuteJobData>(
  'data-import-execute',
  async (job) => {
    const { batchId, userId } = job.data;

    await job.updateProgress(2);
    hub.emit(`user:${userId}`, 'job:progress', {
      jobId: job.id,
      queue: 'data-import-execute',
      progress: 2,
    });

    const batch = await prisma.data_import_batch.findUnique({
      where: { id: batchId },
      include: {
        rows: { orderBy: [{ level: 'asc' }, { rowIndex: 'asc' }] },
      },
    });
    if (!batch) throw new UnrecoverableError(`batch_not_found:${batchId}`);

    if (!IMPORTABLE_MODELS.includes(batch.entityType)) {
      throw new UnrecoverableError(`unsupported_entity:${batch.entityType}`);
    }

    await prisma.data_import_batch.update({
      where: { id: batchId },
      data: { status: 'IMPORTING', updatedAt: Date.now() },
    });

    const parentMapping = (batch.mapping ?? {}) as Record<string, string>;
    const childBatch =
      batch.level === 'MULTI' && batch.childEntityType && batch.childFkColumn
        ? {
            entityType: batch.childEntityType,
            mapping: parentMapping, // v1 reuses the parent mapping; the dedicated childMapping lives in data_import_template
            fkColumn: batch.childFkColumn,
            fkLookup: (batch.childFkLookup as FkLookup | null) ?? 'byId',
            parentKeyColumn: batch.parentKeyColumn,
          }
        : null;

    const parentFields = discoverFieldInfo(batch.entityType);
    const childFields = childBatch ? discoverFieldInfo(childBatch.entityType) : parentFields;

    const parentRows = batch.rows.filter((r) => r.level === 'PARENT');
    const childRows = batch.rows.filter((r) => r.level === 'CHILD');

    const parentIdsByRow = new Map<string, string>();
    let importedCount = 0;
    let updatedCount = 0;
    let failedCount = 0;

    const total = batch.rows.length;
    let processed = 0;

    // PARENT pass — sequential so we can keep the parentId map in sync.
    for (const row of parentRows) {
      const result = await executeOne(
        { id: batch.id, entityType: batch.entityType, upsertKey: batch.upsertKey },
        row,
        parentIdsByRow,
        null,
        [],
        parentFields,
        parentMapping,
        batch.upsertKey,
      );
      if (result.status === 'DONE') {
        parentIdsByRow.set(row.id, result.entityId ?? '');
        if (result.operation === 'CREATE') importedCount++;
        else updatedCount++;
      } else {
        failedCount++;
      }
      await prisma.data_import_row.update({
        where: { id: row.id },
        data: {
          status: result.status,
          operation: result.operation,
          entityId: result.entityId,
          error: result.error,
        },
      });
      processed++;
      if (processed % 25 === 0) {
        const pct = Math.round(5 + (processed / Math.max(1, total)) * 80);
        await job.updateProgress(pct);
        hub.emit(`user:${userId}`, 'job:progress', {
          jobId: job.id,
          queue: 'data-import-execute',
          progress: pct,
        });
      }
    }

    // CHILD pass — batched with Promise.all for throughput.
    for (let i = 0; i < childRows.length; i += ROW_BATCH_SIZE) {
      const slice = childRows.slice(i, i + ROW_BATCH_SIZE);
      const results = await Promise.all(
        slice.map((row) =>
          executeOne(
            { id: batch.id, entityType: batch.entityType, upsertKey: batch.upsertKey },
            row,
            parentIdsByRow,
            childBatch,
            childFields,
            parentFields,
            parentMapping,
            null,
          ),
        ),
      );
      await Promise.all(
        slice.map((row, idx) => {
          const result = results[idx];
          if (!result) return Promise.resolve();
          if (result.status === 'DONE') {
            if (result.operation === 'CREATE') importedCount++;
            else updatedCount++;
          } else {
            failedCount++;
          }
          return prisma.data_import_row.update({
            where: { id: row.id },
            data: {
              status: result.status,
              operation: result.operation,
              entityId: result.entityId,
              error: result.error,
            },
          });
        }),
      );
      processed += slice.length;
      const pct = Math.round(5 + (processed / Math.max(1, total)) * 80);
      await job.updateProgress(pct);
      hub.emit(`user:${userId}`, 'job:progress', {
        jobId: job.id,
        queue: 'data-import-execute',
        progress: pct,
      });
    }

    const finalStatus =
      failedCount === total ? 'FAILED'
      : failedCount > 0 ? 'PARTIAL'
      : 'DONE';

    await prisma.data_import_batch.update({
      where: { id: batchId },
      data: {
        status: finalStatus,
        importedCount,
        failedCount,
        updatedAt: Date.now(),
      },
    });

    await job.updateProgress(95);

    // Enqueue a notification summarizing the run.
    const title =
      finalStatus === 'DONE' ? 'Import complete' :
      finalStatus === 'PARTIAL' ? 'Import partially complete' :
      'Import failed';
    const body =
      `${importedCount} created, ${updatedCount} updated, ${failedCount} failed (of ${total})`;
    notificationQueue
      .add('send', {
        userId,
        title,
        body,
        type: finalStatus === 'FAILED' ? 4 : finalStatus === 'PARTIAL' ? 3 : 2,
        link: `/admin/import/${batchId}`,
      })
      .catch((err: unknown) =>
        logger.warn({ err, batchId }, 'data-import-execute: failed to enqueue notification'),
      );

    await job.updateProgress(100);
    hub.emit(`user:${userId}`, 'job:done', {
      jobId: job.id,
      queue: 'data-import-execute',
      result: { batchId, status: finalStatus, importedCount, updatedCount, failedCount, total },
    });

    logger.info(
      { jobId: job.id, batchId, finalStatus, importedCount, updatedCount, failedCount, total },
      'data-import-execute: done',
    );
  },
  { connection: redis, concurrency: 2 },
);

dataImportExecuteWorker.on('failed', (job, err) => {
  logger.error({ err, jobId: job?.id, data: job?.data }, 'data-import-execute: job failed');
  if (!job?.data) return;
  const { userId, batchId } = job.data;
  hub.emit(`user:${userId}`, 'job:failed', {
    jobId: job.id,
    queue: 'data-import-execute',
    error: err instanceof Error ? err.message : String(err),
  });
  // Mark the batch as FAILED so the UI doesn't leave it stuck in IMPORTING.
  prisma.data_import_batch
    .update({
      where: { id: batchId },
      data: { status: 'FAILED', updatedAt: Date.now() },
    })
    .catch((updateErr: unknown) =>
      logger.error({ updateErr, batchId }, 'data-import-execute: failed to mark batch FAILED on job failure'),
    );
});
