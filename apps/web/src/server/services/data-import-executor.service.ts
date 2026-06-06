import { Prisma, type PrismaClient } from '@prisma/client';
import type { RequestContext } from '../http/context';
import { BadRequestError, NotFoundError } from '../http/errors';
import { IMPORTABLE_MODELS } from '@ga10/shared/schemas/import-registry';
import type { ImportFieldDef } from '@ga10/shared/schemas/import-registry';
import type {
  DataImportRowError,
  DataImportRowResult,
} from '@ga10/shared/schemas/import-registry';
import { discoverEntityFields } from './data-import-autodiscovery.service';
import { mapRowToEntity } from './data-import-mapper.service';
import { computeRowDiff } from './data-import-diff.service';
import {
  createRecord,
  findExistingRecord,
  snapshotVersion,
  upsertRecord,
  type RegistryOptions,
} from './data-import-registry.service';

const CHUNK_SIZE = 100;
const CHUNK_DELAY_MS = 25;
const delay = (ms: number) => new Promise((r) => setTimeout(r, ms));

export interface ExecuteBatchParams {
  upsertKey?: string;
  duplicateStrategy?: 'skip' | 'overwrite' | 'merge' | 'error';
  onProgress?: (progress: { processed: number; total: number; imported: number; updated: number; failed: number }) => void;
}

export interface ExecuteBatchResult {
  batchId: string;
  imported: number;
  updated: number;
  failed: number;
  total: number;
  status: 'DONE' | 'PARTIAL' | 'FAILED';
}

export async function executeBatch(
  ctx: RequestContext,
  batchId: string,
  userId: string,
  params: ExecuteBatchParams = {},
): Promise<ExecuteBatchResult> {
  const client = ctx.prisma as PrismaClient;

  const batch = await client.data_import_batch.findUnique({
    where: { id: batchId },
    include: { rows: { orderBy: { rowIndex: 'asc' } } },
  });
  if (!batch) throw new NotFoundError('batch_not_found');

  if (!IMPORTABLE_MODELS.includes(batch.entityType)) {
    throw new BadRequestError('unsupported_entity');
  }

  const fields: ImportFieldDef[] = discoverEntityFields(batch.entityType);
  const mapping = (batch.mapping ?? {}) as Record<string, string>;
  const upsertKey = params.upsertKey ?? batch.upsertKey ?? undefined;
  const duplicateStrategy: 'skip' | 'overwrite' | 'merge' | 'error' =
    params.duplicateStrategy ??
    (['skip', 'overwrite', 'merge', 'error'] as const).find((s) => s === batch.duplicateStrategy) ??
    'skip';
  const total = batch.rows.length;

  await client.data_import_batch.update({
    where: { id: batchId },
    data: { status: 'IMPORTING', updatedAt: Date.now() },
  });

  let imported = 0;
  let updated = 0;
  let failed = 0;
  let processed = 0;

  for (let i = 0; i < total; i += CHUNK_SIZE) {
    const chunk = batch.rows.slice(i, i + CHUNK_SIZE);

    const results = await Promise.allSettled(
      chunk.map((row) => executeRow(client, batch.entityType, row, mapping, fields, upsertKey, duplicateStrategy, userId, batchId)),
    );

    for (let j = 0; j < results.length; j++) {
      const r = results[j] as PromiseSettledResult<DataImportRowResult>;
      const row = chunk[j]!;
      if (r.status === 'fulfilled') {
        const result = r.value;
        await client.data_import_row.update({
          where: { id: row.id },
          data: {
            status: result.status,
            operation: result.operation ?? 'CREATE',
            entityId: result.entityId ?? null,
            error: result.error ?? null,
            diffJson: (result.diffJson ?? null) as unknown as Prisma.InputJsonValue,
            fieldErrors: (result.fieldErrors ?? null) as unknown as Prisma.InputJsonValue,
          },
        });
        if (result.status === 'DONE') {
          if (result.operation === 'UPDATE') updated++;
          else imported++;
        } else {
          failed++;
        }
      } else {
        const errorMsg = r.reason instanceof Error ? r.reason.message : String(r.reason);
        await client.data_import_row.update({
          where: { id: row.id },
          data: { status: 'FAILED', error: errorMsg },
        });
        failed++;
        ctx.logger.warn({ batchId, rowIndex: row.rowIndex, err: r.reason }, 'data-import-executor: row failed');
      }
      processed++;
    }

    params.onProgress?.({ processed, total, imported, updated, failed });
    if (i + CHUNK_SIZE < total) await delay(CHUNK_DELAY_MS);
  }

  const finalStatus: 'DONE' | 'PARTIAL' | 'FAILED' =
    failed === total ? 'FAILED'
    : failed > 0 ? 'PARTIAL'
    : 'DONE';

  await client.data_import_batch.update({
    where: { id: batchId },
    data: {
      status: finalStatus,
      importedCount: imported,
      failedCount: failed,
      updatedAt: Date.now(),
    },
  });

  return { batchId, imported, updated, failed, total, status: finalStatus };
}

async function executeRow(
  client: PrismaClient,
  entityType: string,
  row: { id: string; rowIndex: number; rawData: unknown },
  mapping: Record<string, string>,
  fields: ImportFieldDef[],
  upsertKey: string | undefined,
  duplicateStrategy: 'skip' | 'overwrite' | 'merge' | 'error',
  userId: string,
  batchId: string,
): Promise<DataImportRowResult> {
  const rawData = (row.rawData ?? {}) as Record<string, unknown>;
  const data = mapRowToEntity(rawData, mapping, fields);
  const registryOpts: RegistryOptions = {
    client,
    importBatchId: batchId,
    actorId: userId,
  };

  if (upsertKey && data[upsertKey] != null) {
    const lookupValue = data[upsertKey] as string;
    const existing = await findExistingRecord(entityType, upsertKey, String(lookupValue), { client });

    if (existing) {
      if (duplicateStrategy === 'skip') {
        return {
          rowIndex: row.rowIndex,
          status: 'DONE',
          operation: 'UPDATE',
          entityId: existing.id,
          diffJson: {},
        };
      }
      if (duplicateStrategy === 'error') {
        const errors: DataImportRowError[] = [
          { field: upsertKey, code: 'duplicate_in_db', message: 'A record with this value already exists' },
        ];
        return {
          rowIndex: row.rowIndex,
          status: 'FAILED',
          operation: 'UPDATE',
          error: 'duplicate_in_db',
          fieldErrors: errors,
        };
      }

      const diff = computeRowDiff(undefined, data);

      const latestVersion = await client.entity_version_log.findFirst({
        where: { entityType, entityId: existing.id },
        orderBy: { version: 'desc' },
        select: { version: true },
      });
      const nextVersion = (latestVersion?.version ?? 0) + 1;
      await snapshotVersion(client, entityType, existing.id, nextVersion, data, batchId);

      await upsertRecord(entityType, { id: existing.id }, data, registryOpts);
      return {
        rowIndex: row.rowIndex,
        status: 'DONE',
        operation: 'UPDATE',
        entityId: existing.id,
        diffJson: diff,
      };
    }
  }

  const created = await createRecord(entityType, data, registryOpts);
  return {
    rowIndex: row.rowIndex,
    status: 'DONE',
    operation: 'CREATE',
    entityId: created.id,
    diffJson: {},
  };
}
