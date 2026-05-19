import { prisma } from '@/server/prisma';

interface PrismaModel {
  findUnique(args: { where: Record<string, unknown> }): Promise<{ id: string } | null>;
  create(args: { data: Record<string, unknown> }): Promise<{ id: string }>;
  upsert(args: { where: Record<string, unknown>; create: Record<string, unknown>; update: Record<string, unknown> }): Promise<{ id: string }>;
  deleteMany(args: { where: { id: { in: string[] } } }): Promise<{ count: number }>;
  update(args: { where: { id: string }; data: Record<string, unknown> }): Promise<{ id: string }>;
}

function resolveModel(entityType: string): PrismaModel {
  const model = (prisma as unknown as Record<string, PrismaModel>)[entityType];
  if (!model || typeof model.findUnique !== 'function') {
    throw new Error(`Unknown entity type: ${entityType}`);
  }
  return model;
}

export function findExistingRecord(
  entityType: string,
  field: string,
  value: string,
): Promise<{ id: string } | null> {
  return resolveModel(entityType).findUnique({ where: { [field]: value } });
}

export function createRecord(
  entityType: string,
  data: Record<string, unknown>,
): Promise<{ id: string }> {
  return resolveModel(entityType).create({ data });
}

export function upsertRecord(
  entityType: string,
  where: Record<string, unknown>,
  data: Record<string, unknown>,
): Promise<{ id: string }> {
  return resolveModel(entityType).upsert({ where, create: data, update: data });
}

export function deleteRecords(
  entityType: string,
  ids: string[],
): Promise<{ count: number }> {
  if (ids.length === 0) return Promise.resolve({ count: 0 });
  return resolveModel(entityType).deleteMany({ where: { id: { in: ids } } });
}
