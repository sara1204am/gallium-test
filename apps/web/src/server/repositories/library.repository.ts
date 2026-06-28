import { Prisma, type PrismaClient } from '@prisma/client';

type Tx = PrismaClient | Prisma.TransactionClient;

export const LIBRARY_TYPES = ['document', 'link', 'video', 'image', 'audio', 'embed'] as const;
export type LibraryType = typeof LIBRARY_TYPES[number];

export const LIBRARY_STATUSES = ['draft', 'published', 'archived'] as const;
export type LibraryStatus = typeof LIBRARY_STATUSES[number];

const LIST_SELECT = {
  id: true,
  name: true,
  description: true,
  type: true,
  fileName: true,
  fileSize: true,
  fileMime: true,
  url: true,
  categoryCt: true,
  tags: true,
  quickLink: true,
  status: true,
  sortOrder: true,
  viewCount: true,
  downloadCount: true,
  officeId: true,
  createdAt: true,
  updatedAt: true,
  createdBy: true,
  expiresAt: true,
  scanStatus: true,
} as const;

const FULL_SELECT = {
  ...LIST_SELECT,
  fileKey: true,
  embedCode: true,
  updatedBy: true,
  aiSummary: true,
  aiTranscript: true,
} as const;

export type LibraryListRow = {
  id: string;
  name: string;
  description: string | null;
  type: string;
  fileName: string | null;
  fileSize: number | null;
  fileMime: string | null;
  url: string | null;
  categoryCt: string | null;
  tags: unknown;
  quickLink: string | null;
  status: string;
  sortOrder: number;
  viewCount: number;
  downloadCount: number;
  officeId: string | null;
  createdAt: Date;
  updatedAt: number;
  createdBy: string;
  expiresAt: Date | null;
  scanStatus: string | null;
  /** MAX(library_log.createdAt) for this item, or null when never accessed. */
  lastAccessed?: Date | null;
  /** True when the current user has starred this item. */
  favorited?: boolean;
};

export type LibraryFullRow = LibraryListRow & {
  fileKey: string | null;
  embedCode: string | null;
  updatedBy: string | null;
  aiSummary: string | null;
  aiTranscript: string | null;
};

// ─── Queries ──────────────────────────────────────────────────────────────────

export async function findAllItems(
  prisma: PrismaClient,
  opts: {
    cursor?: string;
    limit?: number;
    search?: string;
    type?: string;
    status?: string;
    /** Multiselect: filter by any of these types (takes precedence over single `type`). */
    types?: string[];
    /** Multiselect: filter by any of these statuses (takes precedence over single `status`). */
    statuses?: string[];
    /** Multiselect: filter by any of these scan statuses (e.g. ['CLEAN', 'PENDING']). */
    scanStatus?: string[];
    categoryCt?: string;
    /**
     * Multitenancy office allowlist. `undefined` (admin) skips the office
     * filter; `[]` matches nothing (fail-closed). Set by the service from the
     * caller's resolved office scope.
     */
    officeIds?: string[];
    tags?: string[];
    /** Viewer id — used to compute the per-item `favorited` flag. */
    userId?: string;
  },
): Promise<{ items: LibraryListRow[]; nextCursor: string | null; total: number }> {
  const limit = Math.min(opts.limit ?? 50, 100);
  const where = {
    softDelete: false,
    ...(opts.types && opts.types.length > 0
      ? { type: { in: opts.types } }
      : opts.type ? { type: opts.type } : {}),
    ...(opts.statuses && opts.statuses.length > 0
      ? { status: { in: opts.statuses } }
      : opts.status ? { status: opts.status } : {}),
    ...(opts.scanStatus && opts.scanStatus.length > 0 ? { scanStatus: { in: opts.scanStatus } } : {}),
    ...(opts.categoryCt ? { categoryCt: opts.categoryCt } : {}),
    ...(opts.officeIds ? { officeId: { in: opts.officeIds } } : {}),
    ...(opts.search
      ? { name: { contains: opts.search, mode: 'insensitive' as const } }
      : {}),
  };

  const [total, items] = await prisma.$transaction([
    prisma.library.count({ where }),
    prisma.library.findMany({
      where,
      select: LIST_SELECT,
      orderBy: [{ sortOrder: 'asc' }, { createdAt: 'desc' }],
      take: limit + 1,
      ...(opts.cursor ? { cursor: { id: opts.cursor }, skip: 1 } : {}),
    }),
  ]);

  const hasMore = items.length > limit;
  const page = hasMore ? items.slice(0, limit) : items;
  const enriched = await enrichListRows(prisma, page as LibraryListRow[], opts.userId);
  return {
    items: enriched,
    nextCursor: hasMore ? (page[page.length - 1]?.id ?? null) : null,
    total,
  };
}

/**
 * Attach `lastAccessed` (MAX(library_log.createdAt) per item) and `favorited`
 * (scoped to `userId`) to a page of list rows. Two grouped lookups keyed on the
 * page's ids — keeps the main cursor query untouched and avoids N+1.
 */
async function enrichListRows(
  prisma: PrismaClient,
  rows: LibraryListRow[],
  userId?: string,
): Promise<LibraryListRow[]> {
  if (rows.length === 0) return rows;
  const ids = rows.map((r) => r.id);

  const [accessGroups, favorites] = await Promise.all([
    prisma.library_log.groupBy({
      by: ['libraryId'],
      where: { libraryId: { in: ids } },
      _max: { createdAt: true },
    }),
    userId
      ? prisma.library_favorite.findMany({
          where: { userId, libraryId: { in: ids } },
          select: { libraryId: true },
        })
      : Promise.resolve([] as Array<{ libraryId: string }>),
  ]);

  const lastAccessedById = new Map<string, Date | null>(
    accessGroups.map((g) => [g.libraryId, g._max.createdAt ?? null]),
  );
  const favoritedIds = new Set(favorites.map((f) => f.libraryId));

  return rows.map((row) => ({
    ...row,
    lastAccessed: lastAccessedById.get(row.id) ?? null,
    favorited: favoritedIds.has(row.id),
  }));
}

// ─── Dashboard widget-data helpers ────────────────────────────────────────────
// Lean, office-scoped aggregations for the Dashboard Builder library widgets.
// Unlike the DataBrowser service (single `officeId`), these filter by the full
// office-scope allowlist (`officeId IN officeIds`); `undefined` (admin) skips
// the office filter. All exclude soft-deleted rows.

/** Count library items, scoped by office allowlist, optional type/status. */
export async function countLibrary(
  prisma: PrismaClient,
  opts: { officeIds?: string[]; type?: string; status?: string } = {},
): Promise<number> {
  return prisma.library.count({
    where: {
      softDelete: false,
      ...(opts.officeIds ? { officeId: { in: opts.officeIds } } : {}),
      ...(opts.type ? { type: opts.type } : {}),
      ...(opts.status ? { status: opts.status } : {}),
    },
  });
}

/**
 * Top library items by `viewCount` or `downloadCount` (desc) for the
 * top-viewed / top-downloaded list widgets. Scoped by office allowlist.
 */
export async function findTop(
  prisma: PrismaClient,
  opts: {
    officeIds?: string[];
    orderBy: 'viewCount' | 'downloadCount';
    limit?: number;
  },
): Promise<LibraryListRow[]> {
  const limit = Math.min(opts.limit ?? 5, 50);
  const rows = await prisma.library.findMany({
    where: {
      softDelete: false,
      status: 'published',
      ...(opts.officeIds ? { officeId: { in: opts.officeIds } } : {}),
    },
    select: LIST_SELECT,
    orderBy: [{ [opts.orderBy]: 'desc' }, { id: 'asc' }],
    take: limit,
  });
  return rows as LibraryListRow[];
}

export async function findItemById(
  prisma: PrismaClient,
  id: string,
  opts: { officeIds?: string[] } = {},
): Promise<LibraryFullRow | null> {
  return prisma.library.findFirst({
    where: {
      id,
      softDelete: false,
      // Multitenancy: a scoped caller may only resolve an item inside its office
      // allowlist. `undefined` (admin) skips the filter; `[]` matches nothing.
      ...(opts.officeIds ? { officeId: { in: opts.officeIds } } : {}),
    },
    select: FULL_SELECT,
  }) as Promise<LibraryFullRow | null>;
}

/** MAX(library_log.createdAt) for a single item, or null when never accessed. */
export async function lastAccessedAt(
  prisma: PrismaClient,
  libraryId: string,
): Promise<Date | null> {
  const agg = await prisma.library_log.aggregate({
    where: { libraryId },
    _max: { createdAt: true },
  });
  return agg._max.createdAt ?? null;
}

// ─── Favorites ─────────────────────────────────────────────────────────────────

/** Idempotently star an item for a user (no-op if already favorited). */
export async function addFavorite(
  prisma: PrismaClient,
  userId: string,
  libraryId: string,
): Promise<void> {
  await prisma.library_favorite.upsert({
    where: { libraryId_userId: { libraryId, userId } },
    create: { libraryId, userId },
    update: {},
  });
}

/** Idempotently un-star an item for a user (no-op if not favorited). */
export async function removeFavorite(
  prisma: PrismaClient,
  userId: string,
  libraryId: string,
): Promise<void> {
  await prisma.library_favorite.deleteMany({ where: { libraryId, userId } });
}

/** Whether a single item is favorited by the given user. */
export async function isFavorited(
  prisma: PrismaClient,
  userId: string,
  libraryId: string,
): Promise<boolean> {
  const row = await prisma.library_favorite.findUnique({
    where: { libraryId_userId: { libraryId, userId } },
    select: { id: true },
  });
  return row !== null;
}

/** All library ids the user has starred. */
export async function listFavoriteIds(
  prisma: PrismaClient,
  userId: string,
): Promise<string[]> {
  const rows = await prisma.library_favorite.findMany({
    where: { userId },
    select: { libraryId: true },
  });
  return rows.map((r) => r.libraryId);
}

// ─── Access statistics ──────────────────────────────────────────────────────────

export interface DailyAccessCount {
  /** ISO date (YYYY-MM-DD, UTC) of the bucket. */
  date: string;
  views: number;
  downloads: number;
}

/**
 * Daily counts of `view` and `download` log entries for an item over the last
 * `days` days (UTC day buckets). Returns one row per day that has activity,
 * ascending by date; the service pads missing days to a continuous series.
 */
export async function dailyAccessCounts(
  prisma: PrismaClient,
  libraryId: string,
  days = 30,
): Promise<DailyAccessCount[]> {
  const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000);
  type Row = { date: Date; action_type: string; count: bigint };
  const rows = await prisma.$queryRaw<Row[]>(Prisma.sql`
    SELECT date_trunc('day', created_at) AS date,
           action_type,
           COUNT(*)::bigint AS count
    FROM   library_log
    WHERE  library_id = ${libraryId}
      AND  created_at >= ${since}
      AND  action_type IN ('view', 'download', 'quick_link')
    GROUP  BY 1, 2
    ORDER  BY 1 ASC
  `);

  const byDate = new Map<string, DailyAccessCount>();
  for (const row of rows) {
    const key = row.date.toISOString().slice(0, 10);
    const bucket = byDate.get(key) ?? { date: key, views: 0, downloads: 0 };
    const n = Number(row.count);
    if (row.action_type === 'download') bucket.downloads += n;
    else bucket.views += n; // 'view' and public 'quick_link' both count as a view
    byDate.set(key, bucket);
  }
  return Array.from(byDate.values());
}

export async function findItemByQuickLink(
  prisma: PrismaClient,
  slug: string,
): Promise<LibraryFullRow | null> {
  return prisma.library.findFirst({
    where: { quickLink: slug, status: 'published', softDelete: false },
    select: FULL_SELECT,
  }) as Promise<LibraryFullRow | null>;
}

export async function findExpiredItems(
  prisma: PrismaClient,
): Promise<Array<{ id: string }>> {
  return prisma.library.findMany({
    where: {
      softDelete: false,
      status: 'published',
      expiresAt: { lt: new Date() },
    },
    select: { id: true },
  });
}

// ─── Mutations ────────────────────────────────────────────────────────────────

export async function createItem(
  prisma: PrismaClient,
  data: {
    name: string;
    description?: string;
    type: string;
    url?: string;
    embedCode?: string;
    categoryCt?: string;
    tags?: string[];
    officeId?: string;
    expiresAt?: Date;
    sortOrder?: number;
    createdBy: string;
    // file fields (filled after upload confirm)
    fileName?: string;
    fileSize?: number;
    fileKey?: string;
    fileMime?: string;
  },
): Promise<LibraryFullRow> {
  return prisma.library.create({
    data: {
      name: data.name,
      description: data.description,
      type: data.type,
      url: data.url,
      embedCode: data.embedCode,
      categoryCt: data.categoryCt,
      tags: data.tags ?? [],
      officeId: data.officeId,
      expiresAt: data.expiresAt,
      sortOrder: data.sortOrder ?? 0,
      createdBy: data.createdBy,
      updatedAt: Date.now() / 1000,
      status: 'draft',
      // file fields
      fileName: data.fileName,
      fileSize: data.fileSize,
      fileKey: data.fileKey,
      fileMime: data.fileMime,
      scanStatus: data.fileKey ? 'PENDING' : null,
    },
    select: FULL_SELECT,
  }) as Promise<LibraryFullRow>;
}

export async function updateItem(
  prisma: PrismaClient,
  id: string,
  data: Partial<{
    name: string;
    description: string;
    url: string;
    embedCode: string;
    categoryCt: string;
    tags: string[];
    officeId: string;
    expiresAt: Date | null;
    sortOrder: number;
    updatedBy: string;
  }>,
): Promise<LibraryFullRow> {
  return prisma.library.update({
    where: { id },
    data: { ...data, updatedAt: Date.now() / 1000 },
    select: FULL_SELECT,
  }) as Promise<LibraryFullRow>;
}

export async function setStatus(
  prisma: PrismaClient,
  id: string,
  status: LibraryStatus,
  updatedBy: string,
): Promise<void> {
  await prisma.library.update({
    where: { id },
    data: { status, updatedBy, updatedAt: Date.now() / 1000 },
  });
}

export async function confirmUploadFile(
  prisma: PrismaClient,
  id: string,
  scanStatus: 'CLEAN' | 'INFECTED',
): Promise<void> {
  await prisma.library.update({
    where: { id },
    data: { scanStatus, updatedAt: Date.now() / 1000 },
  });
}

/** Set or clear the public quick-link slug for a library item. */
export async function setQuickLink(
  prisma: PrismaClient,
  id: string,
  slug: string | null,
): Promise<void> {
  await prisma.library.update({
    where: { id },
    data: { quickLink: slug, updatedAt: Date.now() / 1000 },
  });
}

export async function softDeleteItem(
  prisma: PrismaClient,
  id: string,
): Promise<void> {
  await prisma.library.update({
    where: { id },
    data: { softDelete: true, updatedAt: Date.now() / 1000 },
  });
}

export async function incrementView(
  prisma: PrismaClient,
  id: string,
): Promise<void> {
  await prisma.library.update({
    where: { id },
    data: { viewCount: { increment: 1 } },
  });
}

export async function incrementDownload(
  prisma: PrismaClient,
  id: string,
): Promise<void> {
  await prisma.library.update({
    where: { id },
    data: { downloadCount: { increment: 1 } },
  });
}

export async function logAccess(
  prisma: PrismaClient,
  data: { libraryId: string; userId?: string; ipAddress?: string; actionType: string; metadata?: Record<string, unknown> },
): Promise<void> {
  await prisma.library_log.create({
    data: {
      libraryId: data.libraryId,
      userId: data.userId,
      ipAddress: data.ipAddress,
      actionType: data.actionType,
      metadata: data.metadata as never,
    },
  });
}

export async function listAccessLogs(
  prisma: PrismaClient,
  libraryId: string,
  cursor?: string,
  limit = 20,
) {
  const items = await prisma.library_log.findMany({
    where: { libraryId },
    orderBy: { createdAt: 'desc' },
    take: limit + 1,
    ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
  });
  const hasMore = items.length > limit;
  const page = hasMore ? items.slice(0, limit) : items;
  return {
    items: page,
    nextCursor: hasMore ? page[page.length - 1]?.id ?? null : null,
  };
}

// ─── Attachments ──────────────────────────────────────────────────────────────

export async function findAttachmentsByEntity(
  prisma: PrismaClient,
  entityType: string,
  entityId: string,
): Promise<Array<{ id: string; libraryId: string; note: string | null; createdAt: Date }>> {
  return prisma.library_attachment.findMany({
    where: { entityType, entityId },
    select: { id: true, libraryId: true, note: true, createdAt: true },
    orderBy: { createdAt: 'desc' },
  });
}

export async function attachItem(
  prisma: PrismaClient,
  data: { libraryId: string; entityType: string; entityId: string; note?: string; createdBy: string },
): Promise<{ id: string }> {
  return prisma.library_attachment.create({
    data: {
      libraryId: data.libraryId,
      entityType: data.entityType,
      entityId: data.entityId,
      note: data.note,
      createdBy: data.createdBy,
    },
    select: { id: true },
  });
}

export async function detachItem(
  prisma: PrismaClient,
  attachmentId: string,
): Promise<void> {
  await prisma.library_attachment.delete({ where: { id: attachmentId } });
}

// ─── Progress ─────────────────────────────────────────────────────────────────

export async function upsertProgress(
  prisma: PrismaClient,
  libraryId: string,
  userId: string,
  progressPct: number,
  lastPosition?: Record<string, unknown>,
): Promise<void> {
  await prisma.library_progress.upsert({
    where: { libraryId_userId: { libraryId, userId } },
    create: { libraryId, userId, progressPct, lastPosition: lastPosition as never },
    update: { progressPct, lastPosition: lastPosition as never, updatedAt: new Date() },
  });
}

export async function findProgress(
  prisma: PrismaClient,
  libraryId: string,
  userId: string,
): Promise<{ progressPct: number; lastPosition: unknown } | null> {
  return prisma.library_progress.findUnique({
    where: { libraryId_userId: { libraryId, userId } },
    select: { progressPct: true, lastPosition: true },
  });
}

// ─── Semantic search (Tier 2) ─────────────────────────────────────────────────

/** pgvector cosine-similarity search over published library items. */
export async function findItemsByEmbedding(
  prisma: PrismaClient,
  params: {
    vectorStr: string;
    limit: number;
    /**
     * Multitenancy office allowlist. `undefined` (admin) skips the office
     * filter; a non-empty list filters `office_id = ANY(...)`; `[]` matches
     * nothing (fail-closed).
     */
    officeIds?: string[];
  },
): Promise<LibraryListRow[]> {
  type Row = LibraryListRow & { score: number };
  let rows: Row[];

  if (params.officeIds) {
    rows = await prisma.$queryRaw<Row[]>(
      Prisma.sql`
        SELECT id, name, description, type, file_name AS "fileName", file_size AS "fileSize",
               file_mime AS "fileMime", url, category_ct AS "categoryCt", tags, quick_link AS "quickLink",
               status, sort_order AS "sortOrder", view_count AS "viewCount",
               download_count AS "downloadCount", office_id AS "officeId",
               created_at AS "createdAt", updated_at AS "updatedAt", created_by AS "createdBy",
               expires_at AS "expiresAt", scan_status AS "scanStatus",
               (1 - (embedding <=> ${params.vectorStr}::vector))::float AS score
        FROM   library
        WHERE  soft_delete = false
          AND  status      = 'published'
          AND  embedding   IS NOT NULL
          AND  office_id   = ANY(${params.officeIds})
        ORDER  BY embedding <=> ${params.vectorStr}::vector
        LIMIT  ${params.limit}
      `,
    );
  } else {
    rows = await prisma.$queryRaw<Row[]>(
      Prisma.sql`
        SELECT id, name, description, type, file_name AS "fileName", file_size AS "fileSize",
               file_mime AS "fileMime", url, category_ct AS "categoryCt", tags, quick_link AS "quickLink",
               status, sort_order AS "sortOrder", view_count AS "viewCount",
               download_count AS "downloadCount", office_id AS "officeId",
               created_at AS "createdAt", updated_at AS "updatedAt", created_by AS "createdBy",
               expires_at AS "expiresAt", scan_status AS "scanStatus",
               (1 - (embedding <=> ${params.vectorStr}::vector))::float AS score
        FROM   library
        WHERE  soft_delete = false
          AND  status      = 'published'
          AND  embedding   IS NOT NULL
        ORDER  BY embedding <=> ${params.vectorStr}::vector
        LIMIT  ${params.limit}
      `,
    );
  }

  return rows as LibraryListRow[];
}

/** Set or clear the embedding for a library item (called by the embed job). */
export async function setLibraryEmbedding(
  prisma: PrismaClient,
  id: string,
  vectorStr: string,
): Promise<void> {
  await prisma.$executeRaw(
    Prisma.sql`UPDATE library SET embedding = ${vectorStr}::vector WHERE id = ${id}`,
  );
}

/** Set AI-generated summary on a library item. */
export async function setLibraryAiSummary(
  prisma: PrismaClient,
  id: string,
  summary: string,
): Promise<void> {
  await prisma.$executeRaw(
    Prisma.sql`UPDATE library SET ai_summary = ${summary} WHERE id = ${id}`,
  );
}

/** Set AI-generated transcript (Whisper) on a library item. */
export async function setLibraryAiTranscript(
  prisma: PrismaClient,
  id: string,
  transcript: string,
): Promise<void> {
  await prisma.$executeRaw(
    Prisma.sql`UPDATE library SET ai_transcript = ${transcript} WHERE id = ${id}`,
  );
}

/** Merge AI-generated tags into the item's existing tags array (deduplicated). */
export async function mergeLibraryTags(
  prisma: PrismaClient,
  id: string,
  newTags: string[],
): Promise<void> {
  const row = await prisma.library.findUnique({ where: { id }, select: { tags: true } });
  const existing = Array.isArray(row?.tags) ? (row.tags as string[]) : [];
  const merged = Array.from(new Set([...existing, ...newTags])).slice(0, 30);
  await prisma.library.update({ where: { id }, data: { tags: merged, updatedAt: Date.now() } });
}

/** Fetch minimal fields needed by the embed-library job. */
export async function findItemForEmbed(
  prisma: PrismaClient,
  id: string,
): Promise<{
  id: string;
  name: string;
  description: string | null;
  type: string;
  fileKey: string | null;
  fileMime: string | null;
  fileName: string | null;
  officeId: string | null;
} | null> {
  return prisma.library.findFirst({
    where: { id, softDelete: false },
    select: { id: true, name: true, description: true, type: true, fileKey: true, fileMime: true, fileName: true, officeId: true },
  });
}

// ─── File versions ─────────────────────────────────────────────────────────────

/**
 * Snapshot the file CURRENTLY on the library item into a `library_file_version`
 * row BEFORE a replace swaps `library.fileKey`.
 *
 * The version number is assigned race-safely inside the same transaction via a
 * `SELECT MAX(version)` with a row-level lock on the parent `library` row (the
 * caller must pass a transaction-scoped `tx`).  The service is responsible for
 * subsequently calling `swapLibraryFile` and bumping `library.fileVersion`.
 *
 * `replacedBy` is the userId of the user performing the replace.
 */
export async function createFileVersion(
  tx: Tx,
  data: {
    libraryId: string;
    fileKey: string;
    fileName: string;
    fileSize: number;
    fileMime: string;
    scanStatus: string | null;
    replacedBy: string;
  },
): Promise<{ id: string; version: number }> {
  // Lock the parent row so concurrent replaces cannot race on version numbers.
  const parent = await tx.library.update({
    where: { id: data.libraryId },
    data: { updatedAt: Date.now() / 1000 }, // no-op bump that acquires the row lock
    select: { fileVersion: true },
  });

  // The current fileVersion on the library item is the version number for this
  // snapshot (i.e. the version being superseded).
  const version = parent.fileVersion;

  const row = await tx.library_file_version.create({
    data: {
      libraryId: data.libraryId,
      version,
      fileKey: data.fileKey,
      fileName: data.fileName,
      fileSize: data.fileSize,
      fileMime: data.fileMime,
      scanStatus: data.scanStatus,
      replacedBy: data.replacedBy,
    },
    select: { id: true, version: true },
  });

  return row;
}

/** List all file-version snapshots for a library item, newest first. */
export async function listFileVersions(
  prisma: PrismaClient,
  libraryId: string,
): Promise<
  Array<{
    id: string;
    version: number;
    fileKey: string;
    fileName: string;
    fileSize: number;
    fileMime: string;
    scanStatus: string | null;
    replacedAt: Date;
    replacedBy: string;
  }>
> {
  return prisma.library_file_version.findMany({
    where: { libraryId },
    orderBy: { version: 'desc' },
    select: {
      id: true,
      version: true,
      fileKey: true,
      fileName: true,
      fileSize: true,
      fileMime: true,
      scanStatus: true,
      replacedAt: true,
      replacedBy: true,
    },
  });
}

// ─── Upload sessions (multipart / resumable) ───────────────────────────────────

/** Insert a new `library_upload_session` row with `status = 'active'`. */
export async function createUploadSession(
  prisma: PrismaClient,
  data: {
    libraryId: string;
    uploadId: string;
    fileKey: string;
    fileMime: string;
    fileSize: number;
    partSize: number;
    totalParts: number;
    kind: 'create' | 'replace';
    createdBy: string;
    expiresAt: Date;
  },
): Promise<{
  id: string;
  libraryId: string;
  uploadId: string;
  fileKey: string;
  fileMime: string;
  fileSize: number;
  partSize: number;
  totalParts: number;
  status: string;
  kind: string;
  createdBy: string;
  createdAt: Date;
  expiresAt: Date;
}> {
  return prisma.library_upload_session.create({
    data: {
      libraryId: data.libraryId,
      uploadId: data.uploadId,
      fileKey: data.fileKey,
      fileMime: data.fileMime,
      fileSize: data.fileSize,
      partSize: data.partSize,
      totalParts: data.totalParts,
      status: 'active',
      kind: data.kind,
      createdBy: data.createdBy,
      expiresAt: data.expiresAt,
    },
    select: {
      id: true,
      libraryId: true,
      uploadId: true,
      fileKey: true,
      fileMime: true,
      fileSize: true,
      partSize: true,
      totalParts: true,
      status: true,
      kind: true,
      createdBy: true,
      createdAt: true,
      expiresAt: true,
    },
  });
}

/** Find a single upload session by id. */
export async function findUploadSession(
  prisma: PrismaClient,
  id: string,
): Promise<{
  id: string;
  libraryId: string;
  uploadId: string;
  fileKey: string;
  fileMime: string;
  fileSize: number;
  partSize: number;
  totalParts: number;
  status: string;
  kind: string;
  createdBy: string;
  createdAt: Date;
  expiresAt: Date;
} | null> {
  return prisma.library_upload_session.findUnique({
    where: { id },
    select: {
      id: true,
      libraryId: true,
      uploadId: true,
      fileKey: true,
      fileMime: true,
      fileSize: true,
      partSize: true,
      totalParts: true,
      status: true,
      kind: true,
      createdBy: true,
      createdAt: true,
      expiresAt: true,
    },
  });
}

/** Transition the status of an upload session. */
export async function setUploadSessionStatus(
  prisma: PrismaClient,
  id: string,
  status: 'active' | 'completed' | 'aborted' | 'expired',
): Promise<void> {
  await prisma.library_upload_session.update({
    where: { id },
    data: { status },
  });
}

/**
 * Return all upload sessions that are still `active` but whose `expiresAt` is
 * before `now`.  Used by the orphan-cleanup sweep.
 */
export async function findExpiredUploadSessions(
  prisma: PrismaClient,
  now: Date,
): Promise<
  Array<{
    id: string;
    libraryId: string;
    uploadId: string;
    fileKey: string;
    expiresAt: Date;
  }>
> {
  return prisma.library_upload_session.findMany({
    where: {
      status: 'active',
      expiresAt: { lt: now },
    },
    select: {
      id: true,
      libraryId: true,
      uploadId: true,
      fileKey: true,
      expiresAt: true,
    },
  });
}

// ─── Replace-file swap ─────────────────────────────────────────────────────────

/**
 * Atomically swap the file columns on a `library` row and bump `fileVersion`.
 * `scanStatus` is reset to `'PENDING'` so the new file must be scanned before
 * it can be downloaded.
 *
 * Must be called within the same transaction as `createFileVersion` so both
 * writes are committed or rolled back together.
 */
export async function swapLibraryFile(
  tx: Tx,
  id: string,
  data: {
    fileKey: string;
    fileName: string;
    fileSize: number;
    fileMime: string;
  },
): Promise<void> {
  await tx.library.update({
    where: { id },
    data: {
      fileKey: data.fileKey,
      fileName: data.fileName,
      fileSize: data.fileSize,
      fileMime: data.fileMime,
      fileVersion: { increment: 1 },
      scanStatus: 'PENDING',
      updatedAt: Date.now() / 1000,
    },
  });
}
