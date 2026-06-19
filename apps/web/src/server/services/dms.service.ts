// DMS service — Tier 1 read + presigned-PUT upload. Casbin enforcement is
// inline (dms:* read for list/download/summary; dms:* write for upload).
import { randomUUID } from 'node:crypto';
import type { RequestContext } from '../http/context';
import { BadRequestError, ForbiddenError, NotFoundError, ValidationError } from '../http/errors';
import { enforce as aclEnforce } from '../auth/acl';
import { resolveOfficeScope } from '../auth/office-scope';
import { createListService } from './_list/create-list-service';
import type { DmsListQuery } from '../http/schemas/dms';
import type { ListResult } from '../repositories/_list/types';
import {
  createPending,
  createPendingVersion,
  findById,
  findByIdIncludeDeleted,
  findOwnedById,
  findVersionById,
  listAll,
  listVersions as listVersionsRepo,
  logAccess,
  markUploaded,
  promoteVersion,
  restoreDms,
  softDeleteDms,
  summarize,
  updateMetadata as updateMetadataRepo,
  type DmsListRow,
  type ListOpts,
} from '../repositories/dms.repository';
import { storage } from '../storage';
import { getRuntimeValue } from '../system-settings/runtime';
import { embedDmsChunkQueue } from '../queues/embed-dms-chunk.queue';
import { env } from '../env';

export interface DmsDto {
  id: string;
  name: string;
  description: string | null;
  category: string | null;
  fileName: string;
  fileMime: string | null;
  fileSize: number | null;
  scanStatus: string | null;
  createdAt: string;
  model: string;
  modelId: string;
  ownerUserId: string;
  tags: string[];
  version: number;
}

function toDto(row: DmsListRow): DmsDto {
  return {
    id: row.id,
    name: row.name,
    description: row.description ?? null,
    category: row.categoryCt ?? null,
    fileName: row.fileName,
    fileMime: row.fileMime ?? null,
    fileSize: row.fileSize ? Number(row.fileSize) : null,
    scanStatus: row.scanStatus ?? null,
    createdAt: (row.createdAt ?? new Date()).toISOString(),
    model: row.model,
    modelId: row.modelId,
    ownerUserId: row.userId,
    tags: row.tags ?? [],
    version: row.version ?? 1,
  };
}

async function requireRead(roles: string[]): Promise<void> {
  if (!(await aclEnforce(roles, 'dms:*', 'read'))) {
    throw new ForbiddenError('dms_read_denied');
  }
}

async function requireWrite(roles: string[]): Promise<void> {
  if (!(await aclEnforce(roles, 'dms:*', 'write'))) {
    throw new ForbiddenError('dms_write_denied');
  }
}

/**
 * List documents (DTO-mapped). Built from the shared list-service factory: ACL
 * enforce (`dms:*` read) → office-scope resolution → repository keyset list.
 * Advanced FilterBuilder groups (`filter`) are translated server-side by the
 * repository. Mirrors `listBeneficiariesService`. No query cache (the previous
 * implementation was uncached; preserving behavior).
 */
export const listDmsService = createListService<DmsListQuery, DmsDto, ListOpts>({
  resource: 'dms:*',
  buildParams: ({ query, scope, sort, filterGroups }) => ({
    cursor: query.cursor,
    limit: query.limit,
    sort,
    filterGroups,
    filters: {
      categoryCt: query.category,
      model: query.model,
      modelId: query.modelId,
      search: query.search,
      // Office-scope allowlist (undefined = admin/cross-office).
      officeIds: scope,
    },
  }),
  repoList: async (prisma, params): Promise<ListResult<DmsDto>> => {
    const r = await listAll(prisma, params);
    return { rows: r.rows.map(toDto), nextCursor: r.nextCursor, total: r.total };
  },
});

export async function bulkSoftDelete(
  ctx: RequestContext,
  roles: string[],
  ids: string[],
): Promise<{ deleted: string[]; failed: Array<{ id: string; error: string }> }> {
  await requireWrite(roles);
  const results = await Promise.allSettled(
    ids.map((id) => softDeleteDocument(ctx, roles, id)),
  );
  const deleted: string[] = [];
  const failed: Array<{ id: string; error: string }> = [];
  results.forEach((r, i) => {
    const id = ids[i] ?? '';
    if (r.status === 'fulfilled') {
      deleted.push(id);
    } else {
      const reason = r.reason as { code?: string; message?: string };
      failed.push({ id, error: reason?.code ?? reason?.message ?? 'unknown' });
    }
  });
  return { deleted, failed };
}

export async function summary(
  ctx: RequestContext,
  roles: string[],
): Promise<{ total: number; last7Days: number; byCategory: Array<{ category: string; count: number }> }> {
  await requireRead(roles);
  return summarize(ctx.prisma);
}

export interface DownloadResult {
  url: string;
  expiresInSec: number;
  fileName: string;
  fileMime: string | null;
}

const DOWNLOAD_TTL_SEC = 5 * 60;

export async function getDownloadUrl(
  ctx: RequestContext,
  roles: string[],
  documentId: string,
): Promise<DownloadResult> {
  await requireRead(roles);
  // Multitenancy: resolving a document outside the caller's office scope must
  // 404 — otherwise this hands out a presigned S3 URL cross-tenant.
  const officeIds = await resolveOfficeScope(ctx, 'dms:*');
  const doc = await findById(ctx.prisma, documentId, { officeIds });
  if (!doc) throw new NotFoundError('dms_not_found');

  if (doc.scanStatus === 'INFECTED') throw new ForbiddenError('file_infected');
  if (doc.scanStatus === 'PENDING') throw new ForbiddenError('file_scan_pending');

  const url = await storage.presign(doc.filePath, 'get', DOWNLOAD_TTL_SEC);

  if (ctx.user) {
    await logAccess(ctx.prisma, {
      userId: ctx.user.id,
      ip: ctx.ip,
      documentId: doc.id,
      actionType: 'DOWNLOAD',
      model: doc.model,
      modelId: doc.modelId,
      fileName: doc.fileName,
      success: true,
    }).catch((err) => ctx.logger.warn({ err, documentId }, 'dms_log: write failed'));
  }

  return { url, expiresInSec: DOWNLOAD_TTL_SEC, fileName: doc.fileName, fileMime: doc.fileMime ?? null };
}

// ─── Write path: init + confirm ──────────────────────────────────────────────

const UPLOAD_TTL_SEC = 5 * 60;
const MB = 1024 * 1024;
// Configurable DMS upload cap (D8): defaults to 100 MB (.claude/rules/storage.md)
// when `upload_max_bytes_dms` is unset.
async function dmsMaxBytes(ctx: RequestContext): Promise<number> {
  return (await getRuntimeValue(ctx, 'upload_max_bytes_dms')) * MB;
}
const ALLOWED_MIME_PREFIXES = ['application/', 'image/', 'text/', 'audio/', 'video/'];

export interface InitUploadInput {
  name: string;
  fileName: string;
  fileMime: string;
  fileSize: number;
  categoryCt?: string;
  description?: string;
  tags?: string[];
  model?: string;
  modelId?: string;
}

export interface InitUploadResult {
  id: string;
  key: string;
  uploadUrl: string;
  expiresInSec: number;
  requiredHeaders: Record<string, string>;
}

function safeFileName(name: string): string {
  return name.replace(/[\\/]/g, '_').replace(/[^\w.-]/g, '_').slice(0, 100);
}

export async function initUpload(
  ctx: RequestContext,
  roles: string[],
  userId: string,
  input: InitUploadInput,
): Promise<InitUploadResult> {
  await requireWrite(roles);

  const maxBytes = await dmsMaxBytes(ctx);
  if (input.fileSize > maxBytes) {
    throw new ValidationError({ file_size: [`exceeds ${Math.floor(maxBytes / MB)}MB limit`] });
  }
  if (input.fileSize <= 0) {
    throw new ValidationError({ file_size: ['must be positive'] });
  }
  if (!ALLOWED_MIME_PREFIXES.some((p) => input.fileMime.startsWith(p))) {
    throw new ValidationError({ file_mime: [`unsupported mime: ${input.fileMime}`] });
  }

  // Default ownership: the document belongs to the uploader. Beneficiary
  // / office attachment (Tier 2) overrides via input.model + modelId.
  const model = input.model ?? 'user';
  const modelId = input.modelId ?? userId;
  const safe = safeFileName(input.fileName);
  const key = `default/${model}/${modelId}/${randomUUID()}-${safe}`;

  const row = await createPending(ctx.prisma, {
    userId,
    name: input.name,
    fileName: safe,
    filePath: key,
    fileMime: input.fileMime,
    fileSize: input.fileSize,
    categoryCt: input.categoryCt,
    description: input.description,
    tags: input.tags,
    model,
    modelId,
    // Office scope: the document belongs to the uploader's office. A scoped
    // uploader always has at least one office; undefined only for an
    // unscoped/admin context, in which case it is left NULL.
    officeId: ctx.user?.officeIds?.[0],
  });

  const uploadUrl = await storage.presign(key, 'put', UPLOAD_TTL_SEC);

  return {
    id: row.id,
    key: row.filePath,
    uploadUrl,
    expiresInSec: UPLOAD_TTL_SEC,
    // The client MUST PUT with this Content-Type — SigV4 signs the header
    // and rejects mismatches. Pass it back so the UI doesn't drift.
    requiredHeaders: { 'content-type': input.fileMime },
  };
}

export interface ConfirmUploadResult {
  id: string;
  status: 'uploaded';
  scanStatus: 'CLEAN' | 'INFECTED';
}

export async function confirmUpload(
  ctx: RequestContext,
  roles: string[],
  userId: string,
  documentId: string,
): Promise<ConfirmUploadResult> {
  await requireWrite(roles);

  const row = await findOwnedById(ctx.prisma, documentId, userId);
  if (!row) throw new NotFoundError('dms_not_found');
  if (row.scanStatus !== 'PENDING') {
    throw new BadRequestError('dms_not_pending');
  }

  const present = await storage.exists(row.filePath);
  if (!present) {
    throw new BadRequestError('upload_not_found');
  }

  // Mock ClamAV stub: flag filenames that contain 'eicar' as infected.
  const scanStatus = /eicar/i.test(row.fileName ?? '') ? 'INFECTED' : 'CLEAN';
  await markUploaded(ctx.prisma, documentId, scanStatus);
  await logAccess(ctx.prisma, {
    userId,
    ip: ctx.ip,
    documentId,
    actionType: 'UPLOAD',
    model: row.model,
    modelId: row.modelId,
    fileName: row.fileName,
    success: true,
  }).catch((err) => ctx.logger.warn({ err, documentId }, 'dms_log: write failed'));

  if (scanStatus === 'CLEAN' && env.QUEUE_EMBED_DMS_CHUNK_ENABLED) {
    embedDmsChunkQueue
      .add('embed', {
        documentId,
        filePath: row.filePath,
        fileName: row.fileName,
        fileMime: row.fileMime ?? undefined,
      })
      .catch((err) => ctx.logger.warn({ err, documentId }, 'embed-dms-chunk: enqueue failed'));
  }

  return { id: documentId, status: 'uploaded', scanStatus };
}

async function requireAdmin(roles: string[]): Promise<void> {
  if (!(await aclEnforce(roles, 'dms:*', 'admin'))) {
    throw new ForbiddenError('dms_admin_denied');
  }
}

export async function softDeleteDocument(
  ctx: RequestContext,
  roles: string[],
  documentId: string,
): Promise<{ id: string }> {
  await requireWrite(roles);
  const officeIds = await resolveOfficeScope(ctx, 'dms:*');
  const doc = await findByIdIncludeDeleted(ctx.prisma, documentId, { officeIds });
  if (!doc || doc.softDelete) throw new NotFoundError('dms_not_found');
  await softDeleteDms(ctx.prisma, documentId);
  if (ctx.user) {
    await logAccess(ctx.prisma, {
      userId: ctx.user.id,
      ip: ctx.ip,
      documentId,
      actionType: 'DELETE',
      model: doc.model,
      modelId: doc.modelId,
      fileName: doc.fileName,
      success: true,
    }).catch((err) => ctx.logger.warn({ err, documentId }, 'dms_log: write failed'));
  }
  return { id: documentId };
}

export async function restoreDocument(
  ctx: RequestContext,
  roles: string[],
  documentId: string,
): Promise<{ id: string }> {
  await requireAdmin(roles);
  const doc = await findByIdIncludeDeleted(ctx.prisma, documentId);
  if (!doc) throw new NotFoundError('dms_not_found');
  if (!doc.softDelete) throw new BadRequestError('dms_not_deleted');
  await restoreDms(ctx.prisma, documentId);
  if (ctx.user) {
    await logAccess(ctx.prisma, {
      userId: ctx.user.id,
      ip: ctx.ip,
      documentId,
      actionType: 'RESTORE',
      model: doc.model,
      modelId: doc.modelId,
      fileName: doc.fileName,
      success: true,
    }).catch((err) => ctx.logger.warn({ err, documentId }, 'dms_log: write failed'));
  }
  return { id: documentId };
}

export interface DmsDetailDto extends DmsDto {
  filePath: string;
  softDelete: boolean;
}

type RawDetailRow = NonNullable<Awaited<ReturnType<typeof findByIdIncludeDeleted>>>;

function toDetailDto(doc: RawDetailRow): DmsDetailDto {
  return {
    id: doc.id,
    name: doc.name,
    description: doc.description ?? null,
    category: doc.categoryCt ?? null,
    fileName: doc.fileName,
    fileMime: doc.fileMime ?? null,
    fileSize: doc.fileSize ? Number(doc.fileSize) : null,
    scanStatus: doc.scanStatus ?? null,
    createdAt: (doc.createdAt ?? new Date()).toISOString(),
    model: doc.model,
    modelId: doc.modelId,
    ownerUserId: doc.userId,
    filePath: doc.filePath,
    softDelete: doc.softDelete ?? false,
    tags: doc.tags ?? [],
    version: doc.version ?? 1,
  };
}

export async function getDetail(
  ctx: RequestContext,
  roles: string[],
  documentId: string,
): Promise<DmsDetailDto> {
  await requireRead(roles);
  const officeIds = await resolveOfficeScope(ctx, 'dms:*');
  const doc = await findByIdIncludeDeleted(ctx.prisma, documentId, { officeIds });
  if (!doc) throw new NotFoundError('dms_not_found');
  return toDetailDto(doc);
}

// ─── Metadata edit ────────────────────────────────────────────────────────────

export interface UpdateMetadataInput {
  name?: string;
  description?: string | null;
  categoryCt?: string | null;
  tags?: string[];
}

export async function updateMetadata(
  ctx: RequestContext,
  roles: string[],
  documentId: string,
  input: UpdateMetadataInput,
): Promise<DmsDetailDto> {
  await requireWrite(roles);
  // Multitenancy: only documents inside the caller's office scope are editable.
  const officeIds = await resolveOfficeScope(ctx, 'dms:*');
  const doc = await findByIdIncludeDeleted(ctx.prisma, documentId, { officeIds });
  if (!doc || doc.softDelete) throw new NotFoundError('dms_not_found');
  const updated = await updateMetadataRepo(ctx.prisma, documentId, input);
  return toDetailDto(updated);
}

// ─── File versioning: init + confirm new version ──────────────────────────────

export interface InitVersionUploadInput {
  fileName: string;
  fileMime: string;
  fileSize: number;
}

export interface InitVersionUploadResult {
  versionId: string;
  version: number;
  key: string;
  uploadUrl: string;
  expiresInSec: number;
  requiredHeaders: Record<string, string>;
}

export async function initVersionUpload(
  ctx: RequestContext,
  roles: string[],
  userId: string,
  documentId: string,
  input: InitVersionUploadInput,
): Promise<InitVersionUploadResult> {
  await requireWrite(roles);

  const maxBytes = await dmsMaxBytes(ctx);
  if (input.fileSize > maxBytes) {
    throw new ValidationError({ file_size: [`exceeds ${Math.floor(maxBytes / MB)}MB limit`] });
  }
  if (input.fileSize <= 0) {
    throw new ValidationError({ file_size: ['must be positive'] });
  }
  if (!ALLOWED_MIME_PREFIXES.some((p) => input.fileMime.startsWith(p))) {
    throw new ValidationError({ file_mime: [`unsupported mime: ${input.fileMime}`] });
  }

  const officeIds = await resolveOfficeScope(ctx, 'dms:*');
  const doc = await findByIdIncludeDeleted(ctx.prisma, documentId, { officeIds });
  if (!doc || doc.softDelete) throw new NotFoundError('dms_not_found');

  const nextVersion = (doc.version ?? 1) + 1;
  const safe = safeFileName(input.fileName);
  const key = `default/${doc.model}/${doc.modelId}/${randomUUID()}-${safe}`;

  const row = await createPendingVersion(ctx.prisma, {
    documentId,
    version: nextVersion,
    userId,
    fileName: safe,
    filePath: key,
    fileMime: input.fileMime,
    fileSize: input.fileSize,
  });

  const uploadUrl = await storage.presign(key, 'put', UPLOAD_TTL_SEC);

  return {
    versionId: row.id,
    version: row.version,
    key: row.filePath,
    uploadUrl,
    expiresInSec: UPLOAD_TTL_SEC,
    requiredHeaders: { 'content-type': input.fileMime },
  };
}

export interface ConfirmVersionUploadResult {
  id: string;
  version: number;
  scanStatus: 'CLEAN' | 'INFECTED';
}

export async function confirmVersionUpload(
  ctx: RequestContext,
  roles: string[],
  userId: string,
  documentId: string,
  versionId: string,
): Promise<ConfirmVersionUploadResult> {
  await requireWrite(roles);

  const officeIds = await resolveOfficeScope(ctx, 'dms:*');
  const doc = await findByIdIncludeDeleted(ctx.prisma, documentId, { officeIds });
  if (!doc || doc.softDelete) throw new NotFoundError('dms_not_found');

  const ver = await findVersionById(ctx.prisma, documentId, versionId);
  if (!ver) throw new NotFoundError('dms_version_not_found');
  if (ver.scanStatus !== 'PENDING') throw new BadRequestError('dms_version_not_pending');

  const present = await storage.exists(ver.filePath);
  if (!present) throw new BadRequestError('upload_not_found');

  // Mock ClamAV stub: flag filenames that contain 'eicar' as infected.
  const scanStatus = /eicar/i.test(ver.fileName ?? '') ? 'INFECTED' : 'CLEAN';
  await promoteVersion(ctx.prisma, {
    documentId,
    versionId,
    scanStatus,
    version: ver.version,
    fileName: ver.fileName,
    filePath: ver.filePath,
    fileMime: ver.fileMime ?? null,
    fileSize: ver.fileSize ? Number(ver.fileSize) : null,
  });

  await logAccess(ctx.prisma, {
    userId,
    ip: ctx.ip,
    documentId,
    actionType: 'UPLOAD',
    model: doc.model,
    modelId: doc.modelId,
    fileName: ver.fileName,
    success: true,
  }).catch((err) => ctx.logger.warn({ err, documentId }, 'dms_log: write failed'));

  // The new file supersedes the previous one: re-embed so RAG chunks track the
  // latest revision (the worker upserts by documentId, replacing stale chunks).
  if (scanStatus === 'CLEAN' && env.QUEUE_EMBED_DMS_CHUNK_ENABLED) {
    embedDmsChunkQueue
      .add('embed', {
        documentId,
        filePath: ver.filePath,
        fileName: ver.fileName,
        fileMime: ver.fileMime ?? undefined,
      })
      .catch((err) => ctx.logger.warn({ err, documentId }, 'embed-dms-chunk: enqueue failed'));
  }

  return { id: documentId, version: ver.version, scanStatus };
}

// ─── Version history: list + per-version download ─────────────────────────────

export interface DmsVersionDto {
  id: string;
  version: number;
  fileName: string;
  fileMime: string | null;
  fileSize: number | null;
  scanStatus: string | null;
  createdAt: string;
  userId: string;
  isCurrent: boolean;
}

export async function listVersions(
  ctx: RequestContext,
  roles: string[],
  documentId: string,
): Promise<DmsVersionDto[]> {
  await requireRead(roles);
  const officeIds = await resolveOfficeScope(ctx, 'dms:*');
  const doc = await findByIdIncludeDeleted(ctx.prisma, documentId, { officeIds });
  if (!doc) throw new NotFoundError('dms_not_found');
  const rows = await listVersionsRepo(ctx.prisma, documentId);
  return rows.map((r) => ({
    id: r.id,
    version: r.version,
    fileName: r.fileName,
    fileMime: r.fileMime ?? null,
    fileSize: r.fileSize ? Number(r.fileSize) : null,
    scanStatus: r.scanStatus ?? null,
    createdAt: r.createdAt.toISOString(),
    userId: r.userId,
    isCurrent: r.version === (doc.version ?? 1),
  }));
}

export async function getVersionDownloadUrl(
  ctx: RequestContext,
  roles: string[],
  documentId: string,
  versionId: string,
): Promise<DownloadResult> {
  await requireRead(roles);
  const officeIds = await resolveOfficeScope(ctx, 'dms:*');
  const doc = await findByIdIncludeDeleted(ctx.prisma, documentId, { officeIds });
  if (!doc) throw new NotFoundError('dms_not_found');

  const ver = await findVersionById(ctx.prisma, documentId, versionId);
  if (!ver) throw new NotFoundError('dms_version_not_found');
  if (ver.scanStatus === 'INFECTED') throw new ForbiddenError('file_infected');
  if (ver.scanStatus === 'PENDING') throw new ForbiddenError('file_scan_pending');

  const url = await storage.presign(ver.filePath, 'get', DOWNLOAD_TTL_SEC);

  if (ctx.user) {
    await logAccess(ctx.prisma, {
      userId: ctx.user.id,
      ip: ctx.ip,
      documentId,
      actionType: 'DOWNLOAD',
      model: doc.model,
      modelId: doc.modelId,
      fileName: ver.fileName,
      success: true,
    }).catch((err) => ctx.logger.warn({ err, documentId }, 'dms_log: write failed'));
  }

  return { url, expiresInSec: DOWNLOAD_TTL_SEC, fileName: ver.fileName, fileMime: ver.fileMime ?? null };
}
