import { Worker } from 'bullmq';
import { redis } from '../redis';
import { prisma } from '../prisma';
import { hub } from '../ws/hub';
import { logger } from '../logger';
import type { ImportFieldDef } from '@ga10/shared/schemas/import-registry';
import { IMPORTABLE_MODELS } from '@ga10/shared/schemas/import-registry';

export interface DataImportJobData {
  batchId: string;
  userId: string;
}

function convertValue(raw: string, type: ImportFieldDef['type']): unknown {
  const trimmed = raw.trim();
  if (!trimmed) return undefined;

  switch (type) {
    case 'number': {
      const n = Number(trimmed);
      return isNaN(n) ? trimmed : n;
    }
    case 'date': {
      const d = new Date(trimmed);
      return isNaN(d.getTime()) ? trimmed : d;
    }
    case 'boolean': {
      if (['true', '1', 'yes', 'y'].includes(trimmed.toLowerCase())) return true;
      if (['false', '0', 'no', 'n'].includes(trimmed.toLowerCase())) return false;
      return trimmed;
    }
    default:
      return trimmed;
  }
}

function mapRowToEntity(
  rawData: Record<string, unknown>,
  mapping: Record<string, string>,
  fields: ImportFieldDef[],
): Record<string, unknown> {
  const result: Record<string, unknown> = { updatedAt: Date.now() };

  for (const field of fields) {
    const sourceCol = mapping[field.name];
    if (!sourceCol) continue;

    const val = rawData[sourceCol];
    if (val == null) continue;

    const strVal = String(val).trim();
    if (!strVal) continue;

    result[field.name] = convertValue(strVal, field.type);
  }

  return result;
}

function discoverFields(entityType: string): ImportFieldDef[] {
  const { Prisma } = require('@prisma/client');
  const model = Prisma.dmmf.datamodel.models.find((m: any) => m.name === entityType);
  if (!model) return [];

  const excluded = new Set([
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

  const typeMap: Record<string, ImportFieldDef['type']> = {
    String: 'string',
    Int: 'number',
    Float: 'number',
    Boolean: 'boolean',
    DateTime: 'date',
  };

  const uniqueMap = new Set<string>();
  for (const idx of model.uniqueIndexes ?? []) {
    for (const f of idx.fields) uniqueMap.add(f);
  }

  return model.fields
    .filter((f: any) => f.kind === 'scalar' && !f.isId && !excluded.has(f.name))
    .map((f: any) => ({
      name: f.name,
      label: f.name.replace(/([A-Z])/g, ' $1').replace(/^./, (s: string) => s.toUpperCase()).replace(/Ct\b/g, '').trim(),
      type: typeMap[f.type] ?? 'string',
      required: f.isRequired && !f.hasDefaultValue,
      unique: uniqueMap.has(f.name),
    }));
}

function resolveModel(entityType: string) {
  const model = (prisma as any)[entityType];
  if (!model || typeof model.findUnique !== 'function') {
    throw new Error(`Unknown entity type: ${entityType}`);
  }
  return model;
}

export const dataImportWorker = new Worker<DataImportJobData>(
  'data-import',
  async (job) => {
    const { batchId, userId } = job.data;

    const batch = await prisma.data_import_batch.findUnique({
      where: { id: batchId },
      include: { rows: { orderBy: { rowIndex: 'asc' } } },
    });
    if (!batch) throw new Error(`batch_not_found:${batchId}`);

    if (!IMPORTABLE_MODELS.includes(batch.entityType)) {
      throw new Error(`unsupported_entity:${batch.entityType}`);
    }

    const fields = discoverFields(batch.entityType);
    const model = resolveModel(batch.entityType);

    const mapping = batch.mapping as Record<string, string>;
    const upsertKey = mapping._upsertKey as string | undefined;
    const total = batch.rows.length;
    let importedCount = 0;
    let updatedCount = 0;
    let failedCount = 0;

    await prisma.data_import_batch.update({
      where: { id: batchId },
      data: { status: 'IMPORTING', updatedAt: Date.now() },
    });

    await job.updateProgress(5);

    for (let i = 0; i < total; i++) {
      const row = batch.rows[i]!;
      const rawData = row.rawData as Record<string, unknown>;

      try {
        const data = mapRowToEntity(rawData, mapping, fields);

        if (upsertKey && data[upsertKey] != null) {
          const existing = await model.findUnique({
            where: { [upsertKey]: data[upsertKey] },
          });

          if (existing) {
            const updated = await model.update({
              where: { id: existing.id },
              data,
            });

            await prisma.data_import_row.update({
              where: { id: row.id },
              data: { status: 'DONE', entityId: updated.id, operation: 'UPDATE' },
            });
            updatedCount++;
          } else {
            const created = await model.create({ data });

            await prisma.data_import_row.update({
              where: { id: row.id },
              data: { status: 'DONE', entityId: created.id, operation: 'CREATE' },
            });
            importedCount++;
          }
        } else {
          const created = await model.create({ data });

          await prisma.data_import_row.update({
            where: { id: row.id },
            data: { status: 'DONE', entityId: created.id, operation: 'CREATE' },
          });
          importedCount++;
        }
      } catch (err) {
        const errorMsg = err instanceof Error ? err.message : String(err);
        await prisma.data_import_row.update({
          where: { id: row.id },
          data: { status: 'FAILED', error: errorMsg },
        });
        failedCount++;
        logger.warn({ batchId, rowIndex: row.rowIndex, err }, 'data-import: row failed');
      }

      if (i % 50 === 0) {
        await job.updateProgress(Math.round(5 + (i / total) * 90));
      }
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

    await job.updateProgress(100);

    hub.emit(`user:${userId}`, 'job:done', {
      jobId: job.id,
      queue: 'data-import',
      result: { batchId, importedCount, updatedCount, failedCount, total },
    });

    logger.info(
      { jobId: job.id, batchId, importedCount, updatedCount, failedCount },
      'data-import: done',
    );
  },
  { connection: redis, concurrency: 1 },
);

dataImportWorker.on('failed', (job, err) => {
  logger.error({ err, jobId: job?.id }, 'data-import job failed');
});
