// Prisma access for the `dms` model. Tier 1 supports list + read + the
// presigned-PUT upload flow. Listing always filters softDelete=false plus
// pending uploads (scanStatus=PENDING) so half-uploaded rows aren't visible
// in the UI until the client confirms. Office-scope filtering lives in the
// service layer (it needs the request user's officeIds claim, not raw DB
// columns).
//
// Pagination + advanced filtering go through the shared Entity List Toolkit
// (`listKeyset` + `translateFilterGroups`), mirroring `beneficiary.repository`.
import type { Prisma, PrismaClient } from '@prisma/client';
import { combineWhere, listKeyset } from './_list/keyset';
import { translateFilterGroups } from './_list/filter-groups';
import type { FilterFieldConfig, FilterGroupDto, ListResult, SortFieldConfig } from './_list/types';

const SELECT_LIST = {
  id: true,
  name: true,
  description: true,
  categoryCt: true,
  fileName: true,
  fileMime: true,
  fileSize: true,
  scanStatus: true,
  createdAt: true,
  updatedAt: true,
  model: true,
  modelId: true,
  userId: true,
  officeId: true,
  tags: true,
  version: true,
} as const;

export interface ListOpts {
  cursor?: string;
  limit?: number;
  sort?: { field: string; dir: 'asc' | 'desc' };
  filters?: {
    categoryCt?: string;
    model?: string;
    modelId?: string;
    /** Office-scope allowlist injected by the service layer (multitenancy). */
    officeIds?: string[];
    /** Case-insensitive substring match against `name`. */
    search?: string;
  };
  /** Advanced FilterBuilder groups, translated server-side (toolkit). */
  filterGroups?: FilterGroupDto[];
}

/** Shape of a listed `dms` row (the `SELECT_LIST` projection). */
export type DmsListRow = {
  id: string;
  name: string;
  description: string | null;
  categoryCt: string | null;
  fileName: string;
  fileMime: string | null;
  fileSize: bigint | number | null;
  scanStatus: string | null;
  createdAt: Date | null;
  updatedAt: number | null;
  model: string;
  modelId: string;
  userId: string;
  officeId: string | null;
  tags: string[];
  version: number | null;
};

// Sortable columns (scalars only — `dms` has no one-hop relation we sort by).
// `createdAt` is a real timestamp so the keyset cursor decodes it back to a Date.
const DMS_SORT_FIELDS: SortFieldConfig = {
  name: {},
  categoryCt: {},
  fileSize: {},
  scanStatus: {},
  createdAt: { isDate: true },
};

// Filterable columns with their logical types (drives FilterBuilder + translation).
const DMS_FILTER_FIELDS: FilterFieldConfig = {
  name: { type: 'text' },
  description: { type: 'text' },
  categoryCt: { type: 'text' },
  fileMime: { type: 'text' },
  fileSize: { type: 'number' },
  // Fixed scan-result enum (CLEAN / INFECTED / PENDING).
  scanStatus: { type: 'select' },
  model: { type: 'text' },
  modelId: { type: 'text' },
  tags: { type: 'array' },
  createdAt: { type: 'date' },
};

/** Base `where`: soft-delete + pending-upload + simple/scope filters. */
function buildWhere(filters: NonNullable<ListOpts['filters']> = {}): Prisma.dmsWhereInput {
  return {
    softDelete: false,
    scanStatus: { not: 'PENDING' },
    ...(filters.categoryCt ? { categoryCt: filters.categoryCt } : {}),
    ...(filters.model ? { model: filters.model } : {}),
    ...(filters.modelId ? { modelId: filters.modelId } : {}),
    ...(filters.officeIds ? { officeId: { in: filters.officeIds } } : {}),
    ...(filters.search ? { name: { contains: filters.search, mode: 'insensitive' } } : {}),
  };
}

export async function listAll(
  prisma: PrismaClient,
  opts: ListOpts = {},
): Promise<ListResult<DmsListRow>> {
  // Base where = simple/scope filters AND any translated advanced filter groups.
  const baseWhere = combineWhere(
    buildWhere(opts.filters) as Record<string, unknown>,
    translateFilterGroups(opts.filterGroups, DMS_FILTER_FIELDS),
  );

  return listKeyset<DmsListRow>({
    findMany: (args) =>
      prisma.dms.findMany({
        where: args.where,
        select: SELECT_LIST,
        orderBy: args.orderBy,
        take: args.take,
      }) as Promise<DmsListRow[]>,
    count: (where) => prisma.dms.count({ where }),
    baseWhere,
    sort: opts.sort,
    sortConfig: DMS_SORT_FIELDS,
    defaultSortField: 'createdAt',
    cursor: opts.cursor,
    limit: opts.limit ?? 25,
  });
}

// ─── Dashboard widget-data helper ─────────────────────────────────────────────
/**
 * Count documents for the Dashboard Builder `kpi.documents` widget. The service
 * layer injects the office-scope allowlist (`officeIds`); `undefined` (admin)
 * skips the office filter. Excludes soft-deleted and still-pending uploads so
 * the count matches what the DMS listing shows.
 */
export async function countDms(
  prisma: PrismaClient,
  opts: { officeIds?: string[]; categoryCt?: string } = {},
): Promise<number> {
  return prisma.dms.count({
    where: {
      softDelete: false,
      scanStatus: { not: 'PENDING' },
      ...(opts.officeIds ? { officeId: { in: opts.officeIds } } : {}),
      ...(opts.categoryCt ? { categoryCt: opts.categoryCt } : {}),
    },
  });
}

export async function findById(
  prisma: PrismaClient,
  id: string,
  opts: { officeIds?: string[] } = {},
) {
  return prisma.dms.findFirst({
    where: {
      id,
      softDelete: false,
      // Multitenancy: a scoped caller may only resolve a document inside its
      // office allowlist. `undefined` (admin) skips the filter entirely.
      ...(opts.officeIds ? { officeId: { in: opts.officeIds } } : {}),
    },
    select: {
      ...SELECT_LIST,
      filePath: true,
    },
  });
}

// Aggregations for the dashboard widget. Three parallel queries (no
// $transaction needed — read-only). The base filter MUST match the listing
// (`buildWhere`/`countDms`): exclude soft-deleted AND still-pending uploads,
// and apply the caller's office scope — otherwise the summary count diverges
// from the list and leaks cross-office aggregates.
export async function summarize(prisma: PrismaClient, opts: { officeIds?: string[] } = {}) {
  const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
  const base: Prisma.dmsWhereInput = {
    softDelete: false,
    scanStatus: { not: 'PENDING' },
    ...(opts.officeIds ? { officeId: { in: opts.officeIds } } : {}),
  };
  const [total, last7Days, byCategoryRaw] = await Promise.all([
    prisma.dms.count({ where: base }),
    prisma.dms.count({ where: { ...base, createdAt: { gte: sevenDaysAgo } } }),
    prisma.dms.groupBy({
      by: ['categoryCt'],
      where: base,
      _count: true,
    }) as unknown as Promise<Array<{ categoryCt: string | null; _count: number }>>,
  ]);
  const byCategory = byCategoryRaw
    .map((r) => ({
      category: r.categoryCt ?? '(uncategorized)',
      count: r._count,
    }))
    .sort((a, b) => b.count - a.count);
  return { total, last7Days, byCategory };
}

export async function logAccess(
  prisma: PrismaClient,
  entry: { userId: string; ip: string; documentId: string; actionType: string; model: string; modelId: string; fileName: string | null; success: boolean },
) {
  const { ip, ...rest } = entry;
  await prisma.dms_log.create({
    data: { ...rest, ipAddress: ip },
  });
}

// ─── Write path ──────────────────────────────────────────────────────────────

export interface CreatePendingInput {
  userId: string;
  name: string;
  fileName: string;
  filePath: string; // storage key
  fileMime: string;
  fileSize: number;
  categoryCt?: string;
  description?: string;
  tags?: string[];
  model: string;
  modelId: string;
  officeId?: string;
}

export async function createPending(prisma: PrismaClient, input: CreatePendingInput) {
  return prisma.dms.create({
    data: {
      userId: input.userId,
      name: input.name,
      fileName: input.fileName,
      filePath: input.filePath,
      fileMime: input.fileMime,
      fileSize: input.fileSize,
      tags: input.tags ?? [],
      categoryCt: input.categoryCt ?? null,
      description: input.description ?? null,
      model: input.model,
      modelId: input.modelId,
      officeId: input.officeId ?? null,
      scanStatus: 'PENDING',
      updatedAt: Date.now(),
    },
    select: { id: true, filePath: true, userId: true },
  });
}

export async function markUploaded(prisma: PrismaClient, id: string, scanStatus: 'CLEAN' | 'INFECTED' = 'CLEAN') {
  return prisma.dms.update({
    where: { id },
    data: { scanStatus, updatedAt: Date.now() },
    select: { id: true, filePath: true, scanStatus: true },
  });
}

export async function softDeleteDms(prisma: PrismaClient, id: string) {
  return prisma.dms.update({
    where: { id },
    data: { softDelete: true, updatedAt: Date.now() },
    select: { id: true },
  });
}

export async function restoreDms(prisma: PrismaClient, id: string) {
  return prisma.dms.update({
    where: { id },
    data: { softDelete: false, updatedAt: Date.now() },
    select: { id: true },
  });
}

export async function findByIdIncludeDeleted(
  prisma: PrismaClient,
  id: string,
  opts: { officeIds?: string[] } = {},
) {
  return prisma.dms.findFirst({
    where: {
      id,
      ...(opts.officeIds ? { officeId: { in: opts.officeIds } } : {}),
    },
    select: {
      ...SELECT_LIST,
      filePath: true,
      softDelete: true,
      parseStatus: true,
    },
  });
}

/** Flag a document as queued for parsing (idempotency + status tracking). */
export async function markParseQueued(prisma: PrismaClient, id: string) {
  return prisma.dms.update({
    where: { id },
    data: { parseStatus: 'QUEUED', updatedAt: Date.now() },
    select: { id: true },
  });
}

// Owner check helper — service-layer enforces non-admin scope.
export async function findOwnedById(prisma: PrismaClient, id: string, ownerId: string) {
  return prisma.dms.findFirst({
    where: { id, userId: ownerId, softDelete: false },
    select: { id: true, filePath: true, fileMime: true, fileSize: true, scanStatus: true, fileName: true, model: true, modelId: true },
  });
}

// ─── Metadata edit + file versioning ─────────────────────────────────────────

export interface UpdateMetadataInput {
  name?: string;
  description?: string | null;
  categoryCt?: string | null;
  tags?: string[];
}

export async function updateMetadata(prisma: PrismaClient, id: string, input: UpdateMetadataInput) {
  return prisma.dms.update({
    where: { id },
    data: {
      ...(input.name !== undefined ? { name: input.name } : {}),
      ...(input.description !== undefined ? { description: input.description } : {}),
      ...(input.categoryCt !== undefined ? { categoryCt: input.categoryCt } : {}),
      ...(input.tags !== undefined ? { tags: input.tags } : {}),
      updatedAt: Date.now(),
    },
    select: { ...SELECT_LIST, filePath: true, softDelete: true, parseStatus: true },
  });
}

export interface CreatePendingVersionInput {
  documentId: string;
  version: number;
  userId: string;
  fileName: string;
  filePath: string; // storage key
  fileMime: string;
  fileSize: number;
}

/**
 * Materialize the base revision (v1) as a downloadable `dms_version` row.
 * The initial upload only creates the `dms` row, so without this the original
 * file is orphaned the moment a v2 is added (version history would start at v2
 * and v1 would be unlistable / unrecoverable). Called once at confirm.
 */
export async function createInitialVersion(
  prisma: PrismaClient,
  input: {
    documentId: string;
    userId: string;
    fileName: string;
    filePath: string;
    fileMime: string | null;
    fileSize: number | null;
    scanStatus: 'CLEAN' | 'INFECTED';
  },
) {
  return prisma.dms_version.create({
    data: {
      documentId: input.documentId,
      version: 1,
      userId: input.userId,
      fileName: input.fileName,
      filePath: input.filePath,
      fileMime: input.fileMime,
      fileSize: input.fileSize,
      scanStatus: input.scanStatus,
    },
    select: { id: true, version: true },
  });
}

export async function createPendingVersion(prisma: PrismaClient, input: CreatePendingVersionInput) {
  return prisma.dms_version.create({
    data: {
      documentId: input.documentId,
      version: input.version,
      userId: input.userId,
      fileName: input.fileName,
      filePath: input.filePath,
      fileMime: input.fileMime,
      fileSize: input.fileSize,
      scanStatus: 'PENDING',
    },
    select: { id: true, version: true, filePath: true },
  });
}

export async function findVersionById(prisma: PrismaClient, documentId: string, versionId: string) {
  return prisma.dms_version.findFirst({
    where: { id: versionId, documentId },
    select: {
      id: true,
      version: true,
      fileName: true,
      filePath: true,
      fileMime: true,
      fileSize: true,
      scanStatus: true,
      userId: true,
    },
  });
}

/**
 * Promote a confirmed pending version to the document's current revision.
 * Atomically flags the version's scan result and mirrors its file columns onto
 * the parent `dms` row so list + download keep pointing at the latest file.
 */
export async function promoteVersion(
  prisma: PrismaClient,
  args: {
    documentId: string;
    versionId: string;
    scanStatus: 'CLEAN' | 'INFECTED';
    version: number;
    fileName: string;
    filePath: string;
    fileMime: string | null;
    fileSize: number | null;
  },
) {
  return prisma.$transaction(async (tx) => {
    await tx.dms_version.update({
      where: { id: args.versionId },
      data: { scanStatus: args.scanStatus },
    });
    await tx.dms.update({
      where: { id: args.documentId },
      data: {
        fileName: args.fileName,
        filePath: args.filePath,
        fileMime: args.fileMime,
        fileSize: args.fileSize,
        scanStatus: args.scanStatus,
        version: args.version,
        updatedAt: Date.now(),
      },
    });
  });
}

export async function listVersions(prisma: PrismaClient, documentId: string) {
  return prisma.dms_version.findMany({
    where: { documentId },
    orderBy: [{ version: 'desc' }],
    select: {
      id: true,
      version: true,
      fileName: true,
      filePath: true,
      fileMime: true,
      fileSize: true,
      scanStatus: true,
      userId: true,
      createdAt: true,
    },
  });
}
