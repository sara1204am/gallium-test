import type { PrismaClient } from '@prisma/client';
import { combineWhere, listKeyset } from './_list/keyset';
import { translateFilterGroups } from './_list/filter-groups';
import type { FilterFieldConfig, FilterGroupDto, SortFieldConfig } from './_list/types';

export async function listSystemLogs(
  prisma: PrismaClient,
  opts: {
    cursor?: string;
    limit: number;
    userId?: string;
    endpoint?: string;
    statusCode?: number;
    actionType?: string;
    from?: Date;
    to?: Date;
  },
) {
  const where = {
    isArchived: false,
    ...(opts.userId ? { userId: opts.userId } : {}),
    ...(opts.endpoint ? { endpoint: { contains: opts.endpoint } } : {}),
    ...(opts.statusCode !== undefined ? { statusCode: opts.statusCode } : {}),
    ...(opts.actionType ? { actionType: opts.actionType } : {}),
    ...((opts.from || opts.to) ? {
      createdAt: {
        ...(opts.from ? { gte: opts.from } : {}),
        ...(opts.to ? { lte: opts.to } : {}),
      },
    } : {}),
  };
  const [rows, total] = await Promise.all([
    prisma.system_log.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      take: opts.limit + 1,
      ...(opts.cursor ? { cursor: { id: opts.cursor }, skip: 1 } : {}),
    }),
    prisma.system_log.count({ where }),
  ]);

  const hasMore = rows.length > opts.limit;
  const page = hasMore ? rows.slice(0, opts.limit) : rows;
  return { rows: page, nextCursor: hasMore ? (page[page.length - 1]?.id ?? null) : null, total };
}

export async function writeSystemLog(
  prisma: PrismaClient,
  data: {
    userId?: string;
    ipAddress?: string;
    method?: string;
    endpoint?: string;
    statusCode?: number;
    responseTime?: number;
    actionType?: string;
    errorMessage?: string;
  },
): Promise<void> {
  await prisma.system_log.create({ data });
}

// Audit access log is read-only / append-only — no office scope, no soft delete.
// Sortable scalar columns (default + cursor sort on `createdAt`).
const AUDIT_SORT_FIELDS: SortFieldConfig = {
  createdAt: { isDate: true },
  logType: {},
  adminUserId: {},
  resultCount: {},
};

// Filterable columns with their logical types (drives FilterBuilder + translation).
const AUDIT_FILTER_FIELDS: FilterFieldConfig = {
  logType: { type: 'select' },
  adminUserId: { type: 'text' },
  resultCount: { type: 'number' },
  ipAddress: { type: 'text' },
  createdAt: { type: 'date' },
};

export type AuditLogRow = {
  id: string;
  adminUserId: string;
  logType: string;
  searchCriteria: unknown;
  resultCount: number;
  createdAt: Date;
  ipAddress: string;
};

export interface AuditLogListParams {
  cursor?: string;
  limit?: number;
  sort?: { field: string; dir: 'asc' | 'desc' };
  filters?: {
    /** Simple toolbar filter — maps to `adminUserId`. */
    userId?: string;
    logType?: string;
    from?: Date;
    to?: Date;
  };
  /** Advanced FilterBuilder groups, translated server-side (toolkit). */
  filterGroups?: FilterGroupDto[];
}

function buildAuditWhere(filters: AuditLogListParams['filters'] = {}): Record<string, unknown> {
  const where: Record<string, unknown> = {};
  if (filters.userId) where.adminUserId = filters.userId;
  if (filters.logType) where.logType = filters.logType;
  if (filters.from || filters.to) {
    where.createdAt = {
      ...(filters.from ? { gte: filters.from } : {}),
      ...(filters.to ? { lte: filters.to } : {}),
    };
  }
  return where;
}

export async function listAuditLogs(
  prisma: PrismaClient,
  params: AuditLogListParams = {},
): Promise<{ rows: AuditLogRow[]; nextCursor?: string; total: number }> {
  // Base where = simple filters AND any translated advanced filter groups.
  const baseWhere = combineWhere(
    buildAuditWhere(params.filters),
    translateFilterGroups(params.filterGroups, AUDIT_FILTER_FIELDS),
  );

  return listKeyset<AuditLogRow>({
    findMany: (args) =>
      prisma.audit_access_log.findMany({
        where: args.where,
        select: {
          id: true,
          adminUserId: true,
          logType: true,
          searchCriteria: true,
          resultCount: true,
          createdAt: true,
          ipAddress: true,
        },
        orderBy: args.orderBy,
        take: args.take,
      }) as Promise<AuditLogRow[]>,
    count: (where) => prisma.audit_access_log.count({ where }),
    baseWhere,
    sort: params.sort,
    sortConfig: AUDIT_SORT_FIELDS,
    defaultSortField: 'createdAt',
    cursor: params.cursor,
    limit: params.limit ?? 25,
  });
}

export async function listAppLogs(
  prisma: PrismaClient,
  opts: {
    cursor?: string;
    limit: number;
    userId?: string;
    module?: string;
    level?: string;
    from?: Date;
    to?: Date;
  },
) {
  const where = {
    ...(opts.userId ? { userId: opts.userId } : {}),
    ...(opts.module ? { module: opts.module } : {}),
    ...(opts.level ? { level: opts.level } : {}),
    ...((opts.from || opts.to) ? {
      createdAt: {
        ...(opts.from ? { gte: opts.from } : {}),
        ...(opts.to ? { lte: opts.to } : {}),
      },
    } : {}),
  };
  const [rows, total] = await Promise.all([
    prisma.unified_application_log.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      take: opts.limit + 1,
      ...(opts.cursor ? { cursor: { id: opts.cursor }, skip: 1 } : {}),
    }),
    prisma.unified_application_log.count({ where }),
  ]);

  const hasMore = rows.length > opts.limit;
  const page = hasMore ? rows.slice(0, opts.limit) : rows;
  return { rows: page, nextCursor: hasMore ? (page[page.length - 1]?.id ?? null) : null, total };
}

export async function writeAppLog(
  prisma: PrismaClient,
  data: {
    userId?: string;
    ipAddress?: string;
    module: string;
    actionType: string;
    metadata?: object;
    level?: string;
  },
): Promise<void> {
  await prisma.unified_application_log.create({ data: { ...data, metadata: data.metadata as never } });
}
