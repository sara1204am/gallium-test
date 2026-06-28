import { randomUUID } from 'node:crypto';
import type { RequestContext } from '../http/context';
import { ConflictError, ForbiddenError, NotFoundError, ValidationError } from '../http/errors';
import { enforce } from '../auth/acl';
import { resolveOfficeScope, narrowOfficeScope } from '../auth/office-scope';
import { storage } from '../storage';
import {
  createMultipartUpload,
  presignUploadPart,
  completeMultipartUpload as s3CompleteMultipart,
  abortMultipartUpload as s3AbortMultipart,
  listParts,
  getObjectRange,
  headObject,
  type HeadObjectResult,
} from '../storage/multipart';
import {
  findAllItems,
  findItemsByEmbedding,
  findItemById,
  findItemByQuickLink,
  createItem,
  updateItem,
  setStatus,
  setQuickLink,
  softDeleteItem,
  incrementView,
  incrementDownload,
  logAccess,
  findAttachmentsByEntity,
  attachItem,
  detachItem,
  upsertProgress,
  findProgress,
  createUploadSession,
  findUploadSession,
  setUploadSessionStatus,
  createFileVersion,
  swapLibraryFile,
  addFavorite,
  removeFavorite,
  isFavorited,
  lastAccessedAt,
  dailyAccessCounts,
  type LibraryListRow,
  type LibraryFullRow,
  type DailyAccessCount,
} from '../repositories/library.repository';
import { embed, fmtVector } from '../ai/embedding';
import { llm } from '../ai/client';
import { embedLibraryQueue } from '../queues/embed-library.queue';
import { checkAiUserRate } from '../auth/rate-limit';
import { fetchLinkMetadata, type LinkMetadata } from './link-metadata';
import { env } from '../env';
// Wired to LU-3's real magic-byte validator (returns `MagicByteResult`) and the
// real `library-scan` BullMQ queue. De-stub completed by LU-INT (Wave 2).
import { validateMagicBytes } from '../scan/magic-bytes';
import { libraryScanQueue } from '../queues/library-scan.queue';
import { MULTIPART_PART_SIZE } from '@ga10/shared';
import type {
  MultipartSession,
  MultipartPartUrl,
  MultipartStatus,
} from '@ga10/shared';
import type {
  LibraryQuery,
  LibraryCreateLinkInput,
  LibraryUploadInitInput,
  LibraryUpdateInput,
  MultipartInitBody,
  MultipartPartBody,
  MultipartCompleteBody,
  LibraryReplaceInitBody,
} from '../http/schemas/library';

// ─── DTOs ────────────────────────────────────────────────────────────────────

export interface LibraryItemDto {
  id: string;
  name: string;
  description: string | null;
  type: string;
  fileName: string | null;
  fileSize: number | null;
  fileMime: string | null;
  url: string | null;
  categoryCt: string | null;
  tags: string[];
  quickLink: string | null;
  status: string;
  sortOrder: number;
  viewCount: number;
  downloadCount: number;
  officeId: string | null;
  createdAt: string;
  expiresAt: string | null;
  scanStatus: string | null;
  /** ISO timestamp of the most recent access (view/download/etc), or null. */
  lastAccessed: string | null;
  /** True when the requesting user has starred this item. */
  favorited: boolean;
}

export interface LibraryItemFullDto extends LibraryItemDto {
  embedCode: string | null;
  aiSummary?: string | null;
  aiTranscript?: string | null;
}

export interface LibraryUploadInitResult {
  id: string;
  uploadUrl: string;
  expiresInSec: number;
  requiredHeaders: Record<string, string>;
}

// ─── Constants ────────────────────────────────────────────────────────────────

const UPLOAD_TTL_SEC = 900;
/** Per-part presigned URL TTL (seconds). Equal to single-PUT TTL. */
const PART_TTL_SEC = 900;
const DOWNLOAD_TTL_SEC = 300;
/** Short TTL for inline file preview URLs served inside the QuickLink SSR page. */
const PUBLIC_VIEW_TTL_SEC = 60;

/** Multipart session lifetime in seconds (24 h). */
const SESSION_TTL_SEC = 60 * 60 * 24;

/**
 * Max allowed deviation between the client-declared file size and the real
 * S3 object size (1 % or 64 KiB, whichever is larger). This tolerates minor
 * rounding differences while still catching oversized uploads.
 */
const SIZE_TOLERANCE_BYTES = 65536; // 64 KiB

/** Number of bytes to read for magic-byte validation. */
const MAGIC_BYTES_READ = 4096;

const ALLOWED_MIME_PREFIXES = [
  'application/pdf',
  'application/msword',
  'application/vnd.openxmlformats',
  'application/vnd.ms-',
  'text/plain',
  'text/csv',
  'image/',
  'video/mp4',
  'video/webm',
  'audio/mpeg',
  'audio/mp4',
  'audio/ogg',
  'audio/wav',
];

// ─── ACL helpers ─────────────────────────────────────────────────────────────

/**
 * Multitenancy resource for office-scope resolution. Library rows carry an
 * `officeId`; a scoped caller may only resolve items inside its office
 * allowlist. An `admin`-action holder (cross-office/superadmin) resolves to
 * `undefined` (no filter). See `dms.service.ts` for the reference pattern.
 */
const LIBRARY_RESOURCE = 'library:*';

async function requireRead(roles: string[]): Promise<void> {
  if (!(await enforce(roles, 'library:*', 'read'))) throw new ForbiddenError('library_read_denied');
}

async function requireWrite(roles: string[]): Promise<void> {
  if (!(await enforce(roles, 'library:*', 'write'))) throw new ForbiddenError('library_write_denied');
}

async function requireAdmin(roles: string[]): Promise<void> {
  if (!(await enforce(roles, 'library:*', 'admin'))) throw new ForbiddenError('library_admin_denied');
}

// ─── DTO mapping ─────────────────────────────────────────────────────────────

function toDto(row: LibraryListRow): LibraryItemDto {
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    type: row.type,
    fileName: row.fileName,
    fileSize: row.fileSize,
    fileMime: row.fileMime,
    url: row.url,
    categoryCt: row.categoryCt,
    tags: Array.isArray(row.tags) ? (row.tags as string[]) : [],
    quickLink: row.quickLink,
    status: row.status,
    sortOrder: row.sortOrder,
    viewCount: row.viewCount,
    downloadCount: row.downloadCount,
    officeId: row.officeId,
    createdAt: row.createdAt.toISOString(),
    expiresAt: row.expiresAt?.toISOString() ?? null,
    scanStatus: row.scanStatus,
    lastAccessed: row.lastAccessed ? row.lastAccessed.toISOString() : null,
    favorited: row.favorited ?? false,
  };
}

function toFullDto(row: LibraryFullRow): LibraryItemFullDto {
  return { 
    ...toDto(row), 
    embedCode: row.embedCode,
    aiSummary: row.aiSummary,
    aiTranscript: row.aiTranscript,
  };
}

// ─── Service ─────────────────────────────────────────────────────────────────

export async function listItems(
  ctx: RequestContext,
  roles: string[],
  query: LibraryQuery,
): Promise<{ items: LibraryItemDto[]; nextCursor: string | null; total: number }> {
  await requireRead(roles);

  // Multitenancy: never trust a client-supplied `officeId`. Narrow it to the
  // caller's office allowlist — a scoped user requesting an out-of-scope office
  // falls back to their full scope; an admin (`undefined`) keeps the filter.
  const scope = await resolveOfficeScope(ctx, LIBRARY_RESOURCE);
  const scopedOfficeIds = narrowOfficeScope(scope, query.officeId);

  // Semantic NL search takes precedence over keyword search when `q` is present.
  if (query.q) {
    const vector = await embed(query.q).catch((err) => {
      ctx.logger.warn({ err, q: query.q?.slice(0, 80) }, 'library.listItems: embedding failed, falling back to keyword');
      return null;
    });
    if (vector) {
      const items = await findItemsByEmbedding(ctx.prisma, {
        vectorStr: fmtVector(vector),
        limit: query.limit ?? 50,
        officeIds: scopedOfficeIds,
      });
      return { items: items.map(toDto), nextCursor: null, total: items.length };
    }
  }

  const result = await findAllItems(ctx.prisma, {
    ...query,
    officeIds: scopedOfficeIds,
    userId: ctx.user?.id,
  });
  return { ...result, items: result.items.map(toDto) };
}

export async function getItem(
  ctx: RequestContext,
  roles: string[],
  id: string,
): Promise<LibraryItemFullDto> {
  await requireRead(roles);
  const officeIds = await resolveOfficeScope(ctx, LIBRARY_RESOURCE);
  const row = await findItemById(ctx.prisma, id, { officeIds });
  if (!row) throw new NotFoundError('library_not_found');
  const [lastAccessed, favorited] = await Promise.all([
    lastAccessedAt(ctx.prisma, id),
    ctx.user?.id ? isFavorited(ctx.prisma, ctx.user.id, id) : Promise.resolve(false),
  ]);
  return toFullDto({ ...row, lastAccessed, favorited });
}

export async function getByQuickLink(
  ctx: RequestContext,
  slug: string,
): Promise<LibraryItemFullDto> {
  const row = await findItemByQuickLink(ctx.prisma, slug);
  if (!row) throw new NotFoundError('library_not_found');
  // Log view without auth — quick links are public for published items
  await Promise.all([
    incrementView(ctx.prisma, row.id),
    logAccess(ctx.prisma, {
      libraryId: row.id,
      ipAddress: ctx.ip,
      actionType: 'quick_link',
    }),
  ]);
  return toFullDto(row);
}

export async function createLinkItem(
  ctx: RequestContext,
  roles: string[],
  userId: string,
  input: LibraryCreateLinkInput,
): Promise<LibraryItemFullDto> {
  await requireWrite(roles);
  const row = await createItem(ctx.prisma, {
    ...input,
    tags: input.tags ?? [],
    createdBy: userId,
  });
  return toFullDto(row);
}

export async function initFileUpload(
  ctx: RequestContext,
  roles: string[],
  userId: string,
  input: LibraryUploadInitInput,
): Promise<LibraryUploadInitResult & { item: LibraryItemFullDto }> {
  await requireWrite(roles);

  if (!ALLOWED_MIME_PREFIXES.some((p) => input.fileMime.startsWith(p))) {
    throw new ValidationError({ fileMime: [`unsupported mime: ${input.fileMime}`] });
  }

  const safeName = input.fileName.replace(/[\\/]/g, '_').replace(/[^\w.-]/g, '_').slice(0, 100);
  const itemId = randomUUID();
  const key = `library/${input.type}/${itemId}/${randomUUID()}-${safeName}`;

  const row = await createItem(ctx.prisma, {
    name: input.name,
    description: input.description,
    type: input.type,
    fileName: safeName,
    fileSize: input.fileSize,
    fileKey: key,
    fileMime: input.fileMime,
    categoryCt: input.categoryCt,
    tags: input.tags ?? [],
    officeId: input.officeId,
    expiresAt: input.expiresAt,
    sortOrder: input.sortOrder,
    createdBy: userId,
  });

  const uploadUrl = await storage.presign(key, 'put', UPLOAD_TTL_SEC);
  return {
    item: toFullDto(row),
    uploadUrl,
    id: row.id,
    expiresInSec: UPLOAD_TTL_SEC,
    requiredHeaders: { 'content-type': input.fileMime },
  };
}

export async function confirmFileUpload(
  ctx: RequestContext,
  roles: string[],
  id: string,
): Promise<LibraryItemFullDto> {
  await requireWrite(roles);
  const officeIds = await resolveOfficeScope(ctx, LIBRARY_RESOURCE);
  const row = await findItemById(ctx.prisma, id, { officeIds });
  if (!row) throw new NotFoundError('library_not_found');
  if (!row.fileKey) throw new ValidationError({ id: ['not a file item'] });

  await runConfirmPipeline(ctx, row.fileKey, row.fileName ?? '', row.fileSize, row.fileMime ?? '', row.type, id);

  await logAccess(ctx.prisma, {
    libraryId: id,
    userId: ctx.user?.id,
    ipAddress: ctx.ip,
    actionType: 'upload_confirm',
    metadata: {
      fileName: row.fileName,
      fileSize: row.fileSize,
      fileMime: row.fileMime,
    },
  });

  const updated = await findItemById(ctx.prisma, id, { officeIds });
  return toFullDto(updated ?? { ...row, scanStatus: 'PENDING' });
}

// ─── Confirm pipeline (shared by single-PUT confirm + multipart complete) ────────

/**
 * S3/MinIO `HeadObject` throws a `NotFound` / `NoSuchKey` error when the key is
 * absent — e.g. a confirm called before the presigned PUT actually landed.
 * Detecting it lets the pipeline surface a clean 400 instead of leaking a raw
 * AWS error as a 500.
 */
function isObjectMissingError(err: unknown): boolean {
  if (typeof err !== 'object' || err === null) return false;
  const e = err as { name?: string; $metadata?: { httpStatusCode?: number } };
  return e.name === 'NotFound' || e.name === 'NoSuchKey' || e.$metadata?.httpStatusCode === 404;
}

/**
 * Shared validation pipeline:
 *   1. HeadObject — object present + size within tolerance of declared size.
 *   2. Ranged GET first 4 KiB → magic-byte validation against declared MIME/type.
 *   3. On mismatch: delete the object, throw 422.
 *   4. Set scanStatus = 'PENDING'; enqueue library-scan job.
 *
 * Callers are responsible for writing the audit log entry afterwards.
 */
async function runConfirmPipeline(
  ctx: RequestContext,
  fileKey: string,
  fileName: string,
  declaredFileSize: number | null,
  declaredFileMime: string,
  declaredType: string,
  libraryId: string,
): Promise<void> {
  // 1. Verify the object is present and size is within tolerance.
  let head: HeadObjectResult;
  try {
    head = await headObject(fileKey);
  } catch (err) {
    if (isObjectMissingError(err)) {
      throw new ValidationError({ id: ['file not uploaded yet'] });
    }
    throw err;
  }
  if (
    declaredFileSize !== null &&
    Math.abs(head.contentLength - declaredFileSize) > SIZE_TOLERANCE_BYTES
  ) {
    await storage.delete(fileKey).catch((err: unknown) =>
      ctx.logger.warn({ err, fileKey }, 'confirmPipeline: delete after size mismatch failed'),
    );
    throw new ValidationError({ fileSize: ['uploaded file size does not match declared size'] });
  }

  // 2. Magic-byte validation — fetch first bytes, compare against declared MIME.
  //    `validateMagicBytes` (LU-3) returns a `MagicByteResult` object, NOT a
  //    bare boolean — the rejection branch keys off `magicOk.ok`.
  const buf = await getObjectRange(fileKey, MAGIC_BYTES_READ);
  const magicOk = await validateMagicBytes(buf, declaredFileMime, declaredType);
  if (!magicOk.ok) {
    await storage.delete(fileKey).catch((err: unknown) =>
      ctx.logger.warn({ err, fileKey }, 'confirmPipeline: delete after magic-byte mismatch failed'),
    );
    ctx.logger.warn(
      {
        fileKey,
        libraryId,
        declaredFileMime,
        declaredType,
        detectedMime: magicOk.detectedMime,
        reason: magicOk.reason,
      },
      'confirmPipeline: magic-byte validation rejected the upload',
    );
    throw new ValidationError({
      fileMime: ['magic_byte_mismatch'],
      reason: magicOk.reason,
      ...(magicOk.detectedMime ? { detectedMime: magicOk.detectedMime } : {}),
    });
  }

  // 3. Set scanStatus = PENDING; enqueue the background scan job.
  await ctx.prisma.library.update({
    where: { id: libraryId },
    data: { scanStatus: 'PENDING', updatedAt: Date.now() / 1000 },
  });

  libraryScanQueue
    .add('scan' as string, { libraryId, fileKey, fileName, userId: ctx.user?.id ?? 'unknown' })
    .catch((err: unknown) =>
      ctx.logger.warn({ err, libraryId }, 'confirmPipeline: library-scan enqueue failed'),
    );
}

// ─── Multipart / resumable upload ─────────────────────────────────────────────

/**
 * Initialize a multipart upload:
 *   - Validates ACL and MIME allowlist.
 *   - Creates a draft `library` row.
 *   - Calls S3 `CreateMultipartUpload`, stores the session.
 *   - Returns the session metadata so the client can begin uploading parts.
 */
export async function initMultipartUpload(
  ctx: RequestContext,
  roles: string[],
  userId: string,
  input: MultipartInitBody,
): Promise<MultipartSession & { item: LibraryItemFullDto }> {
  await requireWrite(roles);

  if (!ALLOWED_MIME_PREFIXES.some((p) => input.fileMime.startsWith(p))) {
    throw new ValidationError({ fileMime: [`unsupported mime: ${input.fileMime}`] });
  }

  const safeName = input.fileName.replace(/[\\/]/g, '_').replace(/[^\w.-]/g, '_').slice(0, 100);
  const itemId = randomUUID();
  const key = `library/${input.type}/${itemId}/${randomUUID()}-${safeName}`;

  // Create draft library row first (gives us the libraryId).
  const row = await createItem(ctx.prisma, {
    name: input.name,
    description: input.description,
    type: input.type,
    fileName: safeName,
    fileSize: input.fileSize,
    fileKey: key,
    fileMime: input.fileMime,
    categoryCt: input.categoryCt,
    tags: input.tags ?? [],
    officeId: input.officeId,
    expiresAt: input.expiresAt,
    sortOrder: input.sortOrder,
    createdBy: userId,
  });

  // Kick off S3 multipart upload.
  const s3UploadId = await createMultipartUpload(key, input.fileMime);

  const partSize = MULTIPART_PART_SIZE;
  const totalParts = Math.ceil(input.fileSize / partSize);
  const expiresAt = new Date(Date.now() + SESSION_TTL_SEC * 1000);

  const session = await createUploadSession(ctx.prisma, {
    libraryId: row.id,
    uploadId: s3UploadId,
    fileKey: key,
    fileMime: input.fileMime,
    fileSize: input.fileSize,
    partSize,
    totalParts,
    kind: 'create',
    createdBy: userId,
    expiresAt,
  });

  await logAccess(ctx.prisma, {
    libraryId: row.id,
    userId,
    ipAddress: ctx.ip,
    actionType: 'upload',
    metadata: {
      fileName: safeName,
      fileSize: input.fileSize,
      fileMime: input.fileMime,
      sessionId: session.id,
    },
  });

  return {
    sessionId: session.id,
    libraryId: row.id,
    partSize,
    totalParts,
    expiresInSec: SESSION_TTL_SEC,
    item: toFullDto(row),
  };
}

/**
 * Presign a single `UploadPart` URL for the client to PUT a chunk directly
 * to MinIO. The session must be `active` and belong to the authenticated user.
 */
export async function presignPart(
  ctx: RequestContext,
  roles: string[],
  sessionId: string,
  input: MultipartPartBody,
): Promise<MultipartPartUrl> {
  await requireWrite(roles);

  const session = await findUploadSession(ctx.prisma, sessionId);
  if (!session) throw new NotFoundError('session_not_found');
  if (session.status !== 'active') throw new ValidationError({ session: ['session_not_active'] });
  if (session.createdBy !== ctx.user?.id) throw new ForbiddenError('session_forbidden');
  if (input.partNumber > session.totalParts) {
    throw new ValidationError({ partNumber: ['part_number_exceeds_total'] });
  }

  const uploadUrl = await presignUploadPart(
    session.fileKey,
    session.uploadId,
    input.partNumber,
    PART_TTL_SEC,
  );

  return { partNumber: input.partNumber, uploadUrl };
}

/**
 * Complete a multipart upload: send the ETag list to S3, run the confirm
 * pipeline (size + magic bytes), set scanStatus=PENDING, enqueue scan job.
 */
export async function completeMultipartUpload(
  ctx: RequestContext,
  roles: string[],
  sessionId: string,
  input: MultipartCompleteBody,
): Promise<LibraryItemFullDto> {
  await requireWrite(roles);

  const session = await findUploadSession(ctx.prisma, sessionId);
  if (!session) throw new NotFoundError('session_not_found');
  if (session.status !== 'active') throw new ValidationError({ session: ['session_not_active'] });
  if (session.createdBy !== ctx.user?.id) throw new ForbiddenError('session_forbidden');

  const officeIds = await resolveOfficeScope(ctx, LIBRARY_RESOURCE);
  const row = await findItemById(ctx.prisma, session.libraryId, { officeIds });
  if (!row) throw new NotFoundError('library_not_found');

  // S3 CompleteMultipartUpload.
  await s3CompleteMultipart(session.fileKey, session.uploadId, input.parts);

  // Mark session completed.
  await setUploadSessionStatus(ctx.prisma, sessionId, 'completed');

  // Run the shared confirm pipeline (HeadObject + magic bytes + enqueue scan).
  await runConfirmPipeline(
    ctx,
    session.fileKey,
    row.fileName ?? '',
    session.fileSize,
    session.fileMime,
    row.type,
    session.libraryId,
  );

  await logAccess(ctx.prisma, {
    libraryId: session.libraryId,
    userId: ctx.user?.id,
    ipAddress: ctx.ip,
    actionType: 'upload_confirm',
    metadata: {
      fileName: row.fileName,
      fileSize: session.fileSize,
      fileMime: session.fileMime,
      sessionId,
    },
  });

  const updated = await findItemById(ctx.prisma, session.libraryId, { officeIds });
  return toFullDto(updated ?? { ...row, scanStatus: 'PENDING' });
}

/**
 * Return resume state: which parts have already been uploaded for a session.
 */
export async function getMultipartStatus(
  ctx: RequestContext,
  roles: string[],
  sessionId: string,
): Promise<MultipartStatus> {
  await requireWrite(roles);

  const session = await findUploadSession(ctx.prisma, sessionId);
  if (!session) throw new NotFoundError('session_not_found');
  if (session.createdBy !== ctx.user?.id) throw new ForbiddenError('session_forbidden');

  if (session.status !== 'active') {
    return {
      status: session.status as MultipartStatus['status'],
      uploadedParts: [],
      totalParts: session.totalParts,
    };
  }

  const parts = await listParts(session.fileKey, session.uploadId);
  return {
    status: 'active',
    uploadedParts: parts.map((p) => p.PartNumber),
    totalParts: session.totalParts,
  };
}

/**
 * Abort a multipart upload: call S3 AbortMultipartUpload, mark session aborted,
 * log the event.
 */
export async function abortMultipartUpload(
  ctx: RequestContext,
  roles: string[],
  sessionId: string,
): Promise<void> {
  await requireWrite(roles);

  const session = await findUploadSession(ctx.prisma, sessionId);
  if (!session) throw new NotFoundError('session_not_found');
  if (session.status !== 'active') throw new ValidationError({ session: ['session_not_active'] });
  if (session.createdBy !== ctx.user?.id) throw new ForbiddenError('session_forbidden');

  await s3AbortMultipart(session.fileKey, session.uploadId);
  await setUploadSessionStatus(ctx.prisma, sessionId, 'aborted');

  await logAccess(ctx.prisma, {
    libraryId: session.libraryId,
    userId: ctx.user?.id,
    ipAddress: ctx.ip,
    actionType: 'multipart_abort',
    metadata: { sessionId },
  });
}

// ─── Replace flow ─────────────────────────────────────────────────────────────

/**
 * Snapshot the current file → `library_file_version`, then start a new upload
 * (single-PUT or multipart depending on file size declared in `input`).
 *
 * Returns either a single-PUT presigned URL (small files) or a multipart
 * session (large files), alongside the `fileVersion` that was snapshotted.
 */
export type ReplaceInitResult =
  | {
      mode: 'single';
      uploadUrl: string;
      expiresInSec: number;
      requiredHeaders: Record<string, string>;
      libraryId: string;
      snapshotVersion: number;
    }
  | {
      mode: 'multipart';
      session: MultipartSession;
      snapshotVersion: number;
    };

export async function replaceFileInit(
  ctx: RequestContext,
  roles: string[],
  userId: string,
  libraryId: string,
  input: LibraryReplaceInitBody,
): Promise<ReplaceInitResult> {
  await requireWrite(roles);

  const officeIds = await resolveOfficeScope(ctx, LIBRARY_RESOURCE);
  const existing = await findItemById(ctx.prisma, libraryId, { officeIds });
  if (!existing) throw new NotFoundError('library_not_found');
  if (!existing.fileKey) throw new ValidationError({ id: ['not a file item'] });

  if (!ALLOWED_MIME_PREFIXES.some((p) => input.fileMime.startsWith(p))) {
    throw new ValidationError({ fileMime: [`unsupported mime: ${input.fileMime}`] });
  }

  const safeName = input.fileName.replace(/[\\/]/g, '_').replace(/[^\w.-]/g, '_').slice(0, 100);
  const newKey = `library/${existing.type}/${libraryId}/${randomUUID()}-${safeName}`;

  // Snapshot current file → library_file_version (within a transaction).
  let snapshotVersion = 0;
  await ctx.prisma.$transaction(async (tx) => {
    const snap = await createFileVersion(tx, {
      libraryId,
      fileKey: existing.fileKey!,
      fileName: existing.fileName ?? '',
      fileSize: existing.fileSize ?? 0,
      fileMime: existing.fileMime ?? '',
      scanStatus: existing.scanStatus,
      replacedBy: userId,
    });
    snapshotVersion = snap.version;

    // Swap the file key on the library row, bump fileVersion, reset scan to PENDING.
    await swapLibraryFile(tx, libraryId, {
      fileKey: newKey,
      fileName: safeName,
      fileSize: input.fileSize,
      fileMime: input.fileMime,
    });
  });

  await logAccess(ctx.prisma, {
    libraryId,
    userId,
    ipAddress: ctx.ip,
    actionType: 'replace',
    metadata: {
      fileName: safeName,
      fileSize: input.fileSize,
      fileMime: input.fileMime,
      version: snapshotVersion,
    },
  });

  // Determine flow by file size (client-declared; actual validation at confirm).
  const MULTIPART_THRESHOLD = parseInt(process.env.MULTIPART_THRESHOLD ?? '16777216', 10);

  if (input.fileSize > MULTIPART_THRESHOLD) {
    const s3UploadId = await createMultipartUpload(newKey, input.fileMime);
    const partSize = MULTIPART_PART_SIZE;
    const totalParts = Math.ceil(input.fileSize / partSize);
    const expiresAt = new Date(Date.now() + SESSION_TTL_SEC * 1000);

    const session = await createUploadSession(ctx.prisma, {
      libraryId,
      uploadId: s3UploadId,
      fileKey: newKey,
      fileMime: input.fileMime,
      fileSize: input.fileSize,
      partSize,
      totalParts,
      kind: 'replace',
      createdBy: userId,
      expiresAt,
    });

    return {
      mode: 'multipart',
      snapshotVersion,
      session: {
        sessionId: session.id,
        libraryId,
        partSize,
        totalParts,
        expiresInSec: SESSION_TTL_SEC,
      },
    };
  }

  // Single-PUT flow.
  const uploadUrl = await storage.presign(newKey, 'put', UPLOAD_TTL_SEC);
  return {
    mode: 'single',
    uploadUrl,
    expiresInSec: UPLOAD_TTL_SEC,
    requiredHeaders: { 'content-type': input.fileMime },
    libraryId,
    snapshotVersion,
  };
}

export async function restoreVersion(
  ctx: RequestContext,
  roles: string[],
  userId: string,
  libraryId: string,
  versionId: string,
): Promise<LibraryItemFullDto> {
  await requireWrite(roles);

  const officeIds = await resolveOfficeScope(ctx, LIBRARY_RESOURCE);
  const existing = await findItemById(ctx.prisma, libraryId, { officeIds });
  if (!existing) throw new NotFoundError('library_not_found');
  if (!existing.fileKey) throw new ValidationError({ id: ['not a file item'] });

  const oldVersion = await ctx.prisma.library_file_version.findUnique({
    where: { id: versionId },
  });
  if (!oldVersion || oldVersion.libraryId !== libraryId) {
    throw new NotFoundError('version_not_found');
  }

  // Snapshot current file → library_file_version (within a transaction).
  let snapshotVersion = 0;
  await ctx.prisma.$transaction(async (tx) => {
    const snap = await createFileVersion(tx, {
      libraryId,
      fileKey: existing.fileKey!,
      fileName: existing.fileName ?? '',
      fileSize: existing.fileSize ?? 0,
      fileMime: existing.fileMime ?? '',
      scanStatus: existing.scanStatus,
      replacedBy: userId,
    });
    snapshotVersion = snap.version;

    // Swap the file key on the library row, bump fileVersion, reset scan to PENDING.
    await swapLibraryFile(tx, libraryId, {
      fileKey: oldVersion.fileKey,
      fileName: oldVersion.fileName,
      fileSize: oldVersion.fileSize,
      fileMime: oldVersion.fileMime,
    });
  });

  await logAccess(ctx.prisma, {
    libraryId,
    userId,
    ipAddress: ctx.ip,
    actionType: 'restore_version',
    metadata: {
      restoredVersionId: versionId,
      fileName: oldVersion.fileName,
      version: snapshotVersion,
    },
  });

  const updated = await findItemById(ctx.prisma, libraryId, { officeIds });
  return toFullDto(updated!);
}

export async function updateItemService(
  ctx: RequestContext,
  roles: string[],
  id: string,
  input: LibraryUpdateInput,
): Promise<LibraryItemFullDto> {
  await requireWrite(roles);
  const officeIds = await resolveOfficeScope(ctx, LIBRARY_RESOURCE);
  const existing = await findItemById(ctx.prisma, id, { officeIds });
  if (!existing) throw new NotFoundError('library_not_found');
  const row = await updateItem(ctx.prisma, id, { ...input, updatedBy: ctx.user?.id });
  return toFullDto(row);
}

export async function publishItem(
  ctx: RequestContext,
  roles: string[],
  id: string,
): Promise<void> {
  await requireWrite(roles);
  const officeIds = await resolveOfficeScope(ctx, LIBRARY_RESOURCE);
  const row = await findItemById(ctx.prisma, id, { officeIds });
  if (!row) throw new NotFoundError('library_not_found');
  if (row.status === 'archived') throw new ValidationError({ status: ['cannot re-publish archived item'] });
  await setStatus(ctx.prisma, id, 'published', ctx.user?.id ?? '');
  if (env.QUEUE_EMBED_LIBRARY_ENABLED) {
    embedLibraryQueue.add('embed', { libraryId: id }).catch((err) =>
      ctx.logger.warn({ err, libraryId: id }, 'embed-library: enqueue failed'),
    );
  }
}

export async function archiveItem(
  ctx: RequestContext,
  roles: string[],
  id: string,
): Promise<void> {
  await requireAdmin(roles);
  const officeIds = await resolveOfficeScope(ctx, LIBRARY_RESOURCE);
  const row = await findItemById(ctx.prisma, id, { officeIds });
  if (!row) throw new NotFoundError('library_not_found');
  await setStatus(ctx.prisma, id, 'archived', ctx.user?.id ?? '');
}

export async function unarchiveItem(
  ctx: RequestContext,
  roles: string[],
  id: string,
): Promise<void> {
  await requireAdmin(roles);
  const officeIds = await resolveOfficeScope(ctx, LIBRARY_RESOURCE);
  const row = await findItemById(ctx.prisma, id, { officeIds });
  if (!row) throw new NotFoundError('library_not_found');
  await setStatus(ctx.prisma, id, 'draft', ctx.user?.id ?? '');
}

export async function unpublishItem(
  ctx: RequestContext,
  roles: string[],
  id: string,
): Promise<void> {
  await requireWrite(roles);
  const officeIds = await resolveOfficeScope(ctx, LIBRARY_RESOURCE);
  const row = await findItemById(ctx.prisma, id, { officeIds });
  if (!row) throw new NotFoundError('library_not_found');
  await setStatus(ctx.prisma, id, 'draft', ctx.user?.id ?? '');
}

export async function deleteItemService(
  ctx: RequestContext,
  roles: string[],
  id: string,
): Promise<void> {
  await requireAdmin(roles);
  const officeIds = await resolveOfficeScope(ctx, LIBRARY_RESOURCE);
  const row = await findItemById(ctx.prisma, id, { officeIds });
  if (!row) throw new NotFoundError('library_not_found');
  await softDeleteItem(ctx.prisma, id);
  await logAccess(ctx.prisma, {
    libraryId: id,
    userId: ctx.user?.id,
    ipAddress: ctx.ip,
    actionType: 'delete',
    metadata: {
      fileName: row.fileName,
      fileSize: row.fileSize,
      fileMime: row.fileMime,
    },
  }).catch((err: unknown) =>
    ctx.logger.warn({ err, libraryId: id }, 'deleteItemService: logAccess failed'),
  );
}

// ─── QuickLink (public sharing) ───────────────────────────────────────────────

export interface QuickLinkResult {
  quickLink: string;
  url: string;
}

/**
 * Enable public sharing for a library item.
 * Generates a cryptographically random UUID as the public token, stores it in
 * library.quickLink, and returns the full public URL.
 * Requires library:write permission and the item to be published.
 */
export async function enableQuickLink(
  ctx: RequestContext,
  roles: string[],
  id: string,
): Promise<QuickLinkResult> {
  await requireWrite(roles);
  const officeIds = await resolveOfficeScope(ctx, LIBRARY_RESOURCE);
  const row = await findItemById(ctx.prisma, id, { officeIds });
  if (!row) throw new NotFoundError('library_not_found');
  if (row.status !== 'published') {
    throw new ValidationError({ status: ['item must be published before enabling a public link'] });
  }
  // Re-use existing slug if already set, otherwise generate a fresh UUID.
  // This keeps the URL stable across repeated enable/disable cycles unless
  // the caller explicitly revokes first.
  const slug = row.quickLink ?? randomUUID();
  await setQuickLink(ctx.prisma, id, slug);
  return { quickLink: slug, url: buildQuickLinkUrl(slug) };
}

/**
 * Disable public sharing — clears library.quickLink so the URL returns 404
 * immediately on the next request. Requires library:write permission.
 */
export async function disableQuickLink(
  ctx: RequestContext,
  roles: string[],
  id: string,
): Promise<void> {
  await requireWrite(roles);
  const officeIds = await resolveOfficeScope(ctx, LIBRARY_RESOURCE);
  const row = await findItemById(ctx.prisma, id, { officeIds });
  if (!row) throw new NotFoundError('library_not_found');
  await setQuickLink(ctx.prisma, id, null);
}

/**
 * Public (no auth) download helper used by GET /api/library/ql/[slug]/download.
 * Validates the item is published, not infected/pending, and is a downloadable
 * file, then returns a short-lived presigned MinIO GET URL.
 */
export async function getPublicDownloadUrl(
  ctx: RequestContext,
  slug: string,
): Promise<{ url: string; filename: string }> {
  const row = await findItemByQuickLink(ctx.prisma, slug);
  if (!row) throw new NotFoundError('library_not_found');
  if (!row.fileKey) throw new ValidationError({ id: ['not a downloadable item'] });
  // Download gate: only CLEAN files may be served (DESIGN §2 hardened download gate).
  if (row.scanStatus === 'PENDING') throw new ConflictError('file_scan_pending');
  if (row.scanStatus === 'INFECTED') throw new ForbiddenError('file_infected');
  if (row.scanStatus !== 'CLEAN') throw new ForbiddenError('file_not_clean');

  const url = await storage.presign(row.fileKey, 'get', DOWNLOAD_TTL_SEC);
  await Promise.all([
    incrementDownload(ctx.prisma, row.id),
    logAccess(ctx.prisma, {
      libraryId: row.id,
      ipAddress: ctx.ip,
      actionType: 'quick_link',
      metadata: { source: 'public_download' },
    }),
  ]);
  return { url, filename: row.fileName ?? 'file' };
}

/**
 * Public (no auth) presigned view URL — used by the QuickLink SSR page to
 * render file items inline (images, audio, video, PDF preview). TTL is short
 * (60 s) so the URL expires quickly after the page is served; a fresh URL is
 * generated on every page load.
 *
 * Only CLEAN files are served; PENDING and INFECTED return null (caller shows
 * a placeholder).
 */
export async function getPublicViewPresignedUrl(
  ctx: RequestContext,
  slug: string,
): Promise<string | null> {
  const row = await findItemByQuickLink(ctx.prisma, slug);
  // Hardened gate: only CLEAN files (DESIGN §2 download gate).
  if (!row?.fileKey || row.scanStatus !== 'CLEAN') return null;
  return storage.presign(row.fileKey, 'get', PUBLIC_VIEW_TTL_SEC);
}

function buildQuickLinkUrl(slug: string): string {
  // APP_URL is the canonical public base URL (e.g. https://app.tutator.com).
  // Fall back to a relative path if not set — callers can resolve it.
  const base = process.env.APP_URL ?? '';
  return `${base}/library/ql/${slug}`;
}

export async function getDownloadUrl(
  ctx: RequestContext,
  roles: string[],
  id: string,
): Promise<{ url: string; filename: string }> {
  await requireRead(roles);
  const officeIds = await resolveOfficeScope(ctx, LIBRARY_RESOURCE);
  const row = await findItemById(ctx.prisma, id, { officeIds });
  if (!row) throw new NotFoundError('library_not_found');
  if (!row.fileKey) throw new ValidationError({ id: ['not a downloadable item'] });
  // Hardened gate: only CLEAN files (DESIGN §2 + §7 download gate D7).
  if (row.scanStatus === 'PENDING') throw new ConflictError('file_scan_pending');
  if (row.scanStatus === 'INFECTED') throw new ForbiddenError('file_infected');
  if (row.scanStatus !== 'CLEAN') throw new ForbiddenError('file_not_clean');
  if (row.status !== 'published') throw new ForbiddenError('item_not_published');

  const url = await storage.presign(row.fileKey, 'get', DOWNLOAD_TTL_SEC);
  await Promise.all([
    incrementDownload(ctx.prisma, id),
    logAccess(ctx.prisma, {
      libraryId: id,
      userId: ctx.user?.id,
      ipAddress: ctx.ip,
      actionType: 'download',
    }),
  ]);
  return { url, filename: row.fileName ?? 'file' };
}

export async function logViewService(
  ctx: RequestContext,
  roles: string[],
  id: string,
  actionType: string,
): Promise<void> {
  await requireRead(roles);
  const officeIds = await resolveOfficeScope(ctx, LIBRARY_RESOURCE);
  const row = await findItemById(ctx.prisma, id, { officeIds });
  if (!row) throw new NotFoundError('library_not_found');
  await Promise.all([
    actionType === 'view' ? incrementView(ctx.prisma, id) : Promise.resolve(),
    logAccess(ctx.prisma, {
      libraryId: id,
      userId: ctx.user?.id,
      ipAddress: ctx.ip,
      actionType,
    }),
  ]);
}

// ─── Attachments ─────────────────────────────────────────────────────────────

export async function listAttachments(
  ctx: RequestContext,
  roles: string[],
  entityType: string,
  entityId: string,
): Promise<Array<{ id: string; libraryId: string; note: string | null; createdAt: string }>> {
  await requireRead(roles);
  const rows = await findAttachmentsByEntity(ctx.prisma, entityType, entityId);
  return rows.map((r) => ({ ...r, createdAt: r.createdAt.toISOString() }));
}

export async function attachLibraryItem(
  ctx: RequestContext,
  roles: string[],
  userId: string,
  data: { libraryId: string; entityType: string; entityId: string; note?: string },
): Promise<{ id: string }> {
  await requireWrite(roles);
  return attachItem(ctx.prisma, { ...data, createdBy: userId });
}

export async function detachLibraryItem(
  ctx: RequestContext,
  roles: string[],
  attachmentId: string,
): Promise<void> {
  await requireWrite(roles);
  await detachItem(ctx.prisma, attachmentId);
}

// ─── Progress ─────────────────────────────────────────────────────────────────

export async function updateProgress(
  ctx: RequestContext,
  roles: string[],
  libraryId: string,
  userId: string,
  progressPct: number,
  lastPosition?: Record<string, unknown>,
): Promise<void> {
  await requireRead(roles);
  await upsertProgress(ctx.prisma, libraryId, userId, progressPct, lastPosition);
}

export async function getProgressService(
  ctx: RequestContext,
  roles: string[],
  libraryId: string,
  userId: string,
): Promise<{ progressPct: number; lastPosition: unknown } | null> {
  await requireRead(roles);
  return findProgress(ctx.prisma, libraryId, userId);
}

// ─── Favorites ─────────────────────────────────────────────────────────────────

/**
 * Star / un-star an item for the requesting user. ACL: any authenticated team
 * member with library read access may favorite (it is a private, per-user
 * marker — no write/admin needed). Idempotent.
 */
export async function toggleFavorite(
  ctx: RequestContext,
  roles: string[],
  id: string,
  on: boolean,
): Promise<{ favorited: boolean }> {
  await requireRead(roles);
  const userId = ctx.user?.id;
  if (!userId) throw new ForbiddenError('auth_required');

  const officeIds = await resolveOfficeScope(ctx, LIBRARY_RESOURCE);
  const row = await findItemById(ctx.prisma, id, { officeIds });
  if (!row) throw new NotFoundError('library_not_found');

  if (on) await addFavorite(ctx.prisma, userId, id);
  else await removeFavorite(ctx.prisma, userId, id);

  return { favorited: on };
}

// ─── Statistics ────────────────────────────────────────────────────────────────

export interface LibraryStats {
  views: number;
  downloads: number;
  /** 0–100 normalized popularity (views + 2×downloads, capped). */
  popularity: number;
  daily: DailyAccessCount[];
}

/**
 * Aggregate access statistics for the Statistics tab. `views`/`downloads` come
 * from the item counters; `daily` is the real 30-day access trend from
 * `library_log`, padded to a continuous day series.
 */
export async function getStats(
  ctx: RequestContext,
  roles: string[],
  id: string,
  days = 30,
): Promise<LibraryStats> {
  await requireRead(roles);
  const officeIds = await resolveOfficeScope(ctx, LIBRARY_RESOURCE);
  const row = await findItemById(ctx.prisma, id, { officeIds });
  if (!row) throw new NotFoundError('library_not_found');

  const sparse = await dailyAccessCounts(ctx.prisma, id, days);
  const daily = padDailySeries(sparse, days);

  const views = row.viewCount;
  const downloads = row.downloadCount;
  const popularity = computePopularity(views, downloads);

  return { views, downloads, popularity, daily };
}

/** Build a continuous ascending day series (one bucket per day, zero-filled). */
function padDailySeries(sparse: DailyAccessCount[], days: number): DailyAccessCount[] {
  const byDate = new Map(sparse.map((d) => [d.date, d]));
  const out: DailyAccessCount[] = [];
  const today = new Date();
  for (let i = days - 1; i >= 0; i--) {
    const d = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate() - i));
    const key = d.toISOString().slice(0, 10);
    out.push(byDate.get(key) ?? { date: key, views: 0, downloads: 0 });
  }
  return out;
}

/** Normalize views + weighted downloads onto a 0–100 scale (log-dampened). */
function computePopularity(views: number, downloads: number): number {
  const raw = views + downloads * 2;
  if (raw <= 0) return 0;
  // log scale so a handful of views isn't 0% and a viral item isn't pinned at 100.
  const score = Math.round((Math.log10(raw + 1) / Math.log10(1001)) * 100);
  return Math.max(0, Math.min(100, score));
}

// ─── AI metadata suggestion (synchronous capability) ─────────────────────────────

export interface MetadataSuggestion {
  name: string;
  category: string;
  tags: string[];
  summary: string;
}

interface RawSuggestion {
  name?: unknown;
  category?: unknown;
  tags?: unknown;
  summary?: unknown;
}

/**
 * AI capability: suggest a name, category, tags and a one-line summary for a new
 * resource from either a file descriptor (`filename` + `mime`) or a link
 * (`url`, whose OG metadata is fetched first via the SSRF-guarded util).
 *
 * Synchronous — calls the unified LLM client directly. Rate-limited per user
 * (shared AI budget) and token usage is logged for cost monitoring.
 */
export async function suggestMetadata(
  ctx: RequestContext,
  roles: string[],
  input: { filename?: string; mime?: string; url?: string },
): Promise<MetadataSuggestion> {
  await requireWrite(roles);
  const userId = ctx.user?.id;
  if (!userId) throw new ForbiddenError('auth_required');
  await checkAiUserRate(userId);

  if (!input.filename && !input.url) {
    throw new ValidationError({ input: ['either filename or url is required'] });
  }

  // For links, enrich the prompt with fetched OG metadata (best-effort).
  let linkMeta: LinkMetadata | null = null;
  if (input.url) {
    linkMeta = await fetchLinkMetadata(input.url).catch((err: unknown) => {
      ctx.logger.warn({ err, url: input.url }, 'suggestMetadata: link metadata fetch failed');
      return null;
    });
  }

  const system = [
    'You classify resources for a knowledge library and return STRICT JSON.',
    'Return an object with exactly these keys: name (string, a concise human title),',
    'category (string, a single short category label), tags (array of 3-6 short lowercase keyword strings),',
    'summary (string, one sentence, max 160 characters). Do not include any other keys or prose.',
  ].join(' ');

  const descriptor = input.url
    ? [
        `Resource type: web link.`,
        `URL: ${input.url}`,
        linkMeta?.title ? `Page title: ${linkMeta.title}` : '',
        linkMeta?.siteName ? `Site: ${linkMeta.siteName}` : '',
        linkMeta?.description ? `Page description: ${linkMeta.description}` : '',
      ]
    : [
        `Resource type: uploaded file.`,
        `File name: ${input.filename}`,
        input.mime ? `MIME type: ${input.mime}` : '',
      ];
  const user = descriptor.filter(Boolean).join('\n');

  const completion = await llm().complete({ system, user, json: true, maxTokens: 300 });

  // Cost monitoring — log token usage per call (no raw response persisted).
  ctx.logger.info(
    {
      capability: 'library.suggestMetadata',
      userId,
      kind: input.url ? 'link' : 'file',
      model: completion.model,
      inputTokens: completion.usage?.inputTokens,
      outputTokens: completion.usage?.outputTokens,
    },
    'ai.capability.usage',
  );

  return parseSuggestion(completion.text, input, linkMeta);
}

/** Parse + sanitize the LLM JSON, falling back to sensible defaults per field. */
function parseSuggestion(
  text: string,
  input: { filename?: string; url?: string },
  linkMeta: LinkMetadata | null,
): MetadataSuggestion {
  let raw: RawSuggestion = {};
  try {
    raw = JSON.parse(text) as RawSuggestion;
  } catch {
    raw = {};
  }

  const fallbackName =
    linkMeta?.title ??
    (input.filename ? input.filename.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim() : '') ??
    '';

  const name = typeof raw.name === 'string' && raw.name.trim() ? raw.name.trim().slice(0, 255) : fallbackName.slice(0, 255);
  const category = typeof raw.category === 'string' ? raw.category.trim().slice(0, 100) : '';
  const tags = Array.isArray(raw.tags)
    ? raw.tags
        .filter((t): t is string => typeof t === 'string')
        .map((t) => t.trim().toLowerCase().slice(0, 50))
        .filter(Boolean)
        .slice(0, 6)
    : [];
  const summary = typeof raw.summary === 'string' ? raw.summary.trim().slice(0, 300) : '';

  return { name, category, tags, summary };
}
