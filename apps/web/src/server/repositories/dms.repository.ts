// Prisma access for the `dms` model. Tier 1 supports list + read + the
// presigned-PUT upload flow. Listing always filters softDelete=false plus
// pending uploads (scanStatus=PENDING) so half-uploaded rows aren't visible
// in the UI until the client confirms. Office-scope filtering lives in the
// service layer (it needs the request user's officeIds claim, not raw DB
// columns).
import type { Prisma, PrismaClient } from '@prisma/client';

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
  categoryCt?: string;
  model?: string;
  modelId?: string;
  /** Office-scope allowlist injected by the service layer (multitenancy). */
  officeIds?: string[];
  /** Case-insensitive substring match against `name`. */
  search?: string;
  /** Cursor-based pagination (preferred). Mutually exclusive with offset. */
  cursor?: string;
  /** Field/dir to sort by. Defaults to createdAt desc. */
  sort?: { field: 'name' | 'categoryCt' | 'fileSize' | 'scanStatus' | 'createdAt'; dir: 'asc' | 'desc' };
  limit: number;
  /** Legacy offset pagination (only honored when no cursor is provided). */
  offset?: number;
}

const DATE_SORT_FIELDS = new Set<string>(['createdAt']);

type CursorPayload = { sortValue: string; id: string };

function encodeCursor(row: { id: string } & Record<string, unknown>, sortField: string): string {
  const raw = row[sortField];
  const sortValue = raw instanceof Date ? raw.toISOString() : String(raw ?? '');
  return Buffer.from(JSON.stringify({ sortValue, id: row.id })).toString('base64');
}

function decodeCursor(cursor: string): CursorPayload | null {
  try {
    return JSON.parse(Buffer.from(cursor, 'base64').toString('utf-8')) as CursorPayload;
  } catch {
    return null;
  }
}

export async function listAll(prisma: PrismaClient, opts: ListOpts) {
  const baseWhere: Prisma.dmsWhereInput = {
    softDelete: false,
    scanStatus: { not: 'PENDING' },
    ...(opts.categoryCt ? { categoryCt: opts.categoryCt } : {}),
    ...(opts.model ? { model: opts.model } : {}),
    ...(opts.modelId ? { modelId: opts.modelId } : {}),
    ...(opts.officeIds ? { officeId: { in: opts.officeIds } } : {}),
    ...(opts.search ? { name: { contains: opts.search, mode: 'insensitive' } } : {}),
  };

  const sortField = opts.sort?.field ?? 'createdAt';
  const sortDir = opts.sort?.dir ?? 'desc';
  const orderBy: Prisma.dmsOrderByWithRelationInput[] = [
    { [sortField]: sortDir } as Prisma.dmsOrderByWithRelationInput,
    { id: 'asc' },
  ];

  // Cursor pagination — preferred path. Stable across pages because the
  // orderBy tail is `id asc`, giving a deterministic tiebreaker.
  if (opts.cursor || !opts.offset) {
    let where: Prisma.dmsWhereInput = baseWhere;
    if (opts.cursor) {
      const decoded = decodeCursor(opts.cursor);
      if (decoded) {
        const cursorSortVal: unknown = DATE_SORT_FIELDS.has(sortField)
          ? new Date(decoded.sortValue)
          : decoded.sortValue;
        const ltgt = sortDir === 'desc' ? 'lt' : 'gt';
        where = {
          AND: [
            baseWhere,
            {
              OR: [
                { [sortField]: { [ltgt]: cursorSortVal } } as Prisma.dmsWhereInput,
                { [sortField]: cursorSortVal as never, id: { gt: decoded.id } } as Prisma.dmsWhereInput,
              ],
            },
          ],
        };
      }
    }

    const [rows, total] = await Promise.all([
      prisma.dms.findMany({
        where,
        select: SELECT_LIST,
        orderBy,
        take: opts.limit + 1,
      }),
      prisma.dms.count({ where: baseWhere }),
    ]);

    const hasMore = rows.length > opts.limit;
    if (hasMore) rows.pop();
    const lastRow = rows[rows.length - 1];
    const nextCursor = hasMore && lastRow ? encodeCursor(lastRow as { id: string } & Record<string, unknown>, sortField) : undefined;

    return { items: rows, total, nextCursor };
  }

  // Legacy offset path — kept for any out-of-tree callers still passing
  // `offset` directly. Cursor mode is the path the DataBrowser UI uses.
  const [items, total] = await prisma.$transaction([
    prisma.dms.findMany({
      where: baseWhere,
      select: SELECT_LIST,
      orderBy,
      take: opts.limit,
      skip: opts.offset,
    }),
    prisma.dms.count({ where: baseWhere }),
  ]);
  return { items, total, nextCursor: undefined as string | undefined };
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

// Aggregations for /reports. Three parallel queries (no $transaction needed
// — these are read-only and don't need atomic isolation).
export async function summarize(prisma: PrismaClient) {
  const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
  const [total, last7Days, byCategoryRaw] = await Promise.all([
    prisma.dms.count({ where: { softDelete: false } }),
    prisma.dms.count({ where: { softDelete: false, createdAt: { gte: sevenDaysAgo } } }),
    prisma.dms.groupBy({
      by: ['categoryCt'],
      where: { softDelete: false },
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
    },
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
    select: { ...SELECT_LIST, filePath: true, softDelete: true },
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
