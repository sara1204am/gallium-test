import type { Prisma } from '@prisma/client';
import type { RequestContext } from '../http/context';
import { NotFoundError } from '../http/errors';
import { resolveOfficeScope } from '../auth/office-scope';

export interface HistoryFilters {
  status?: string;
  entityType?: string;
  level?: 'SINGLE' | 'MULTI';
  fromDate?: Date;
  toDate?: Date;
  limit?: number;
  cursor?: string;
}

export interface BatchListItem {
  id: string;
  userId: string;
  officeId: string | null;
  entityType: string;
  fileName: string;
  status: string;
  level: string;
  validationStatus: string;
  parentEntityType: string | null;
  childEntityType: string | null;
  importedCount: number;
  failedCount: number;
  totalRows: number;
  createdAt: string;
  updatedAt: number;
}

export interface BatchDetail extends BatchListItem {
  mapping: Record<string, string>;
  fileKeyParent: string | null;
  fileKeyChild: string | null;
  parentKeyColumn: string | null;
  childFkColumn: string | null;
  childFkLookup: string | null;
  upsertKey: string | null;
  duplicateStrategy: string;
  fileEncoding: string | null;
  validationErrors: unknown;
  jobId: string | null;
}

export interface BatchRowItem {
  id: string;
  rowIndex: number;
  status: string;
  operation: string;
  entityId: string | null;
  error: string | null;
  level: string;
  parentRowId: string | null;
  diffJson: Record<string, unknown> | null;
  fieldErrors: Array<{ field: string; code: string; message: string }> | null;
}

export interface RowListPage {
  rows: BatchRowItem[];
  total: number;
  nextCursor: string | null;
}

function toListItem(row: {
  id: string;
  userId: string;
  officeId: string | null;
  entityType: string;
  fileName: string;
  status: string;
  level: string;
  validationStatus: string;
  parentEntityType: string | null;
  childEntityType: string | null;
  importedCount: number;
  failedCount: number;
  totalRows: number;
  createdAt: Date;
  updatedAt: number;
}): BatchListItem {
  return {
    id: row.id,
    userId: row.userId,
    officeId: row.officeId,
    entityType: row.entityType,
    fileName: row.fileName,
    status: row.status,
    level: row.level,
    validationStatus: row.validationStatus,
    parentEntityType: row.parentEntityType,
    childEntityType: row.childEntityType,
    importedCount: row.importedCount,
    failedCount: row.failedCount,
    totalRows: row.totalRows,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt,
  };
}

export async function listBatchesForUser(
  ctx: RequestContext,
  userId: string,
  filters: HistoryFilters = {},
): Promise<{ rows: BatchListItem[]; nextCursor: string | null }> {
  const officeIds = await resolveOfficeScope(ctx, 'data_import:*');
  const where: Prisma.data_import_batchWhereInput = {};
  if (officeIds === undefined) {
    where.userId = userId;
  } else if (officeIds.length === 0) {
    return { rows: [], nextCursor: null };
  } else {
    where.OR = [{ userId }, { officeId: { in: officeIds } }];
  }
  if (filters.status) where.status = filters.status;
  if (filters.entityType) where.entityType = filters.entityType;
  if (filters.level) where.level = filters.level;
  if (filters.fromDate || filters.toDate) {
    where.createdAt = {};
    if (filters.fromDate) (where.createdAt as { gte?: Date }).gte = filters.fromDate;
    if (filters.toDate) (where.createdAt as { lte?: Date }).lte = filters.toDate;
  }

  const limit = Math.min(filters.limit ?? 20, 100);
  const rows = await ctx.prisma.data_import_batch.findMany({
    where,
    orderBy: { createdAt: 'desc' },
    take: limit + 1,
    ...(filters.cursor ? { cursor: { id: filters.cursor }, skip: 1 } : {}),
  });
  const hasMore = rows.length > limit;
  const page = hasMore ? rows.slice(0, limit) : rows;
  return {
    rows: page.map(toListItem),
    nextCursor: hasMore ? page[page.length - 1]?.id ?? null : null,
  };
}

export async function getBatchDetail(
  ctx: RequestContext,
  batchId: string,
  userId: string,
): Promise<BatchDetail> {
  const officeIds = await resolveOfficeScope(ctx, 'data_import:*');
  const row = await ctx.prisma.data_import_batch.findUnique({ where: { id: batchId } });
  if (!row) throw new NotFoundError('batch_not_found');

  const isOwner = row.userId === userId;
  const inScope = officeIds === undefined || (row.officeId && officeIds.includes(row.officeId));
  if (!isOwner && !inScope) throw new NotFoundError('batch_not_found');

  return {
    ...toListItem(row),
    mapping: (row.mapping as Record<string, string>) ?? {},
    fileKeyParent: row.fileKeyParent,
    fileKeyChild: row.fileKeyChild,
    parentKeyColumn: row.parentKeyColumn,
    childFkColumn: row.childFkColumn,
    childFkLookup: row.childFkLookup,
    upsertKey: row.upsertKey,
    duplicateStrategy: row.duplicateStrategy,
    fileEncoding: row.fileEncoding,
    validationErrors: row.validationErrors,
    jobId: row.jobId,
  };
}

export async function getBatchRows(
  ctx: RequestContext,
  batchId: string,
  filters: { status?: string; level?: 'PARENT' | 'CHILD'; cursor?: string; limit?: number } = {},
): Promise<RowListPage> {
  const where: Prisma.data_import_rowWhereInput = { batchId };
  if (filters.status) where.status = filters.status;
  if (filters.level) where.level = filters.level;
  const limit = Math.min(filters.limit ?? 50, 200);

  const [rows, total] = await Promise.all([
    ctx.prisma.data_import_row.findMany({
      where,
      orderBy: { rowIndex: 'asc' },
      take: limit + 1,
      ...(filters.cursor ? { cursor: { id: filters.cursor }, skip: 1 } : {}),
    }),
    ctx.prisma.data_import_row.count({ where: { batchId } }),
  ]);
  const hasMore = rows.length > limit;
  const page = hasMore ? rows.slice(0, limit) : rows;
  return {
    total,
    nextCursor: hasMore ? page[page.length - 1]?.id ?? null : null,
    rows: page.map((r) => ({
      id: r.id,
      rowIndex: r.rowIndex,
      status: r.status,
      operation: r.operation,
      entityId: r.entityId,
      error: r.error,
      level: r.level,
      parentRowId: r.parentRowId,
      rawData: (r.rawData as Record<string, unknown> | null) ?? null,
      diffJson: (r.diffJson as Record<string, unknown> | null) ?? null,
      fieldErrors: (r.fieldErrors as Array<{ field: string; code: string; message: string }> | null) ?? null,
    })),
  };
}
