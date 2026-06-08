import { prisma as defaultPrisma } from '@/server/prisma';
import type { PrismaClient } from '@prisma/client';

interface PrismaModel {
  findUnique(args: { where: Record<string, unknown> }): Promise<{ id: string } | null>;
  create(args: { data: Record<string, unknown> }): Promise<{ id: string }>;
  upsert(args: {
    where: Record<string, unknown>;
    create: Record<string, unknown>;
    update: Record<string, unknown>;
  }): Promise<{ id: string }>;
  deleteMany(args: { where: { id: { in: string[] } } }): Promise<{ count: number }>;
  update(args: { where: { id: string }; data: Record<string, unknown> }): Promise<{ id: string }>;
}

export interface RegistryOptions {
  client?: PrismaClient;
  importBatchId?: string;
  actorId?: string;
}

function resolveModel(client: PrismaClient, entityType: string): PrismaModel {
  const model = (client as unknown as Record<string, PrismaModel>)[entityType];
  if (!model || typeof model.findUnique !== 'function') {
    throw new Error(`Unknown entity type: ${entityType}`);
  }
  return model;
}

export function findExistingRecord(
  entityType: string,
  field: string,
  value: string,
  options: RegistryOptions = {},
): Promise<{ id: string } | null> {
  const client = options.client ?? defaultPrisma;
  return resolveModel(client, entityType).findUnique({ where: { [field]: value } });
}

export async function createRecord(
  entityType: string,
  data: Record<string, unknown>,
  options: RegistryOptions = {},
): Promise<{ id: string }> {
  const client = options.client ?? defaultPrisma;
  const created = await resolveModel(client, entityType).create({ data });

  if (options.importBatchId) {
    await client.entity_audit_log
      .create({
        data: {
          model: entityType,
          entityId: created.id,
          operation: 'create',
          userId: options.actorId ?? null,
          importBatchId: options.importBatchId,
        },
      })
      .catch(() => undefined);
  }

  return created;
}

export async function upsertRecord(
  entityType: string,
  where: Record<string, unknown>,
  data: Record<string, unknown>,
  options: RegistryOptions = {},
): Promise<{ id: string }> {
  const client = options.client ?? defaultPrisma;
  const result = await resolveModel(client, entityType).upsert({ where, create: data, update: data });

  if (options.importBatchId) {
    await client.entity_audit_log
      .create({
        data: {
          model: entityType,
          entityId: result.id,
          operation: 'upsert',
          userId: options.actorId ?? null,
          importBatchId: options.importBatchId,
        },
      })
      .catch(() => undefined);
  }

  return result;
}

export async function deleteRecords(
  entityType: string,
  ids: string[],
  options: RegistryOptions = {},
): Promise<{ count: number }> {
  if (ids.length === 0) return { count: 0 };
  const client = options.client ?? defaultPrisma;
  const result = await resolveModel(client, entityType).deleteMany({ where: { id: { in: ids } } });

  if (options.importBatchId) {
    await Promise.all(
      ids.map((id) =>
        client.entity_audit_log
          .create({
            data: {
              model: entityType,
              entityId: id,
              operation: 'delete',
              userId: options.actorId ?? null,
              importBatchId: options.importBatchId,
            },
          })
          .catch(() => undefined),
      ),
    );
  }

  return result;
}

export async function snapshotVersion(
  client: PrismaClient,
  entityType: string,
  entityId: string,
  version: number,
  snapshot: Record<string, unknown>,
  importBatchId?: string,
): Promise<void> {
  await client.entity_version_log
    .create({
      data: {
        entityType,
        entityId,
        version,
        snapshot: snapshot as Parameters<typeof client.entity_version_log.create>[0]['data']['snapshot'],
        importBatchId: importBatchId ?? null,
      },
    })
    .catch(() => undefined);
}
