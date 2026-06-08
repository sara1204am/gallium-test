import { repoGetMany, repoGetOne } from '@/lib/data/repo-helpers';
import { selectBackend } from '@/lib/data/selector';
import { ApiError } from './auth';
import type {
  MultipartCompleteInput,
  MultipartInitInput,
  MultipartPartUrl,
  MultipartSession,
  MultipartStatus,
} from '@ga10/shared';

function readCookie(name: string): string | null {
  if (typeof document === 'undefined') return null;
  for (const part of document.cookie.split(';')) {
    const [k, ...rest] = part.trim().split('=');
    if (k === name) return decodeURIComponent(rest.join('='));
  }
  return null;
}

async function call<T>(path: string, init: RequestInit = {}, csrf = false): Promise<T> {
  const headers: Record<string, string> = {
    'content-type': 'application/json',
    ...(init.headers as Record<string, string> | undefined),
  };
  if (csrf) {
    const c = readCookie('ga10_csrf');
    if (c) headers['x-csrf-token'] = c;
  }
  const res = await fetch(path, { ...init, credentials: 'include', headers });
  if (res.status === 204) return undefined as T;
  let body: unknown = null;
  const text = await res.text();
  if (text) { try { body = JSON.parse(text); } catch { body = text; } }
  if (!res.ok) {
    // Carry `error.details` through: the upload flow keys off the Zod-shaped
    // `details` payload (e.g. `{ fileMime: ['magic_byte_mismatch'] }`) to map a
    // generic 400 `invalid` to the right `library.upload.error.*` message.
    const err = (body as { error?: { code?: string; details?: unknown } } | null)?.error;
    throw new ApiError(res.status, err?.code ?? 'http_error', err?.details);
  }
  return body as T;
}

export type LibraryType = 'document' | 'link' | 'video' | 'image' | 'audio' | 'embed';
export type LibraryStatus = 'draft' | 'published' | 'archived';

export interface LibraryItem {
  id: string;
  name: string;
  description: string | null;
  type: LibraryType;
  fileName: string | null;
  fileSize: number | null;
  fileMime: string | null;
  url: string | null;
  embedCode: string | null;
  categoryCt: string | null;
  tags: string[];
  quickLink: string | null;
  status: LibraryStatus;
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
  aiSummary?: string | null;
  aiTranscript?: string | null;
}

export interface LibraryListResult {
  items: LibraryItem[];
  nextCursor: string | null;
  total: number;
}

export interface CreateLinkInput {
  name: string;
  description?: string;
  type: 'link' | 'embed';
  url?: string;
  embedCode?: string;
  categoryCt?: string;
  tags?: string[];
  officeId?: string;
  expiresAt?: string;
  sortOrder?: number;
}

export interface UploadInitInput {
  name: string;
  description?: string;
  type: 'document' | 'image' | 'audio' | 'video';
  fileName: string;
  fileMime: string;
  fileSize: number;
  categoryCt?: string;
  tags?: string[];
  officeId?: string;
  expiresAt?: string;
}

export interface UploadInitResult {
  id: string;
  item: LibraryItem;
  uploadUrl: string;
  expiresInSec: number;
  requiredHeaders: Record<string, string>;
}

export async function listLibrary(opts: {
  cursor?: string;
  limit?: number;
  search?: string;
  type?: LibraryType;
  status?: LibraryStatus;
  /** Multiselect: filter by any of these types. Serialized as comma-separated `types` param. */
  types?: LibraryType[];
  /** Multiselect: filter by any of these statuses. Serialized as comma-separated `statuses` param. */
  statuses?: LibraryStatus[];
  /** Single scan status filter (CLEAN | INFECTED | PENDING). */
  scanStatus?: string;
  categoryCt?: string;
  officeId?: string;
} = {}): Promise<LibraryListResult> {
  // DATA-005: offline reads come from the `library` syncSnapshot (REG-006).
  if (selectBackend() === 'offline') {
    const items = await repoGetMany<LibraryItem>('library', {
      where: {
        ...(opts.type ? { type: opts.type } : {}),
        ...(opts.status ? { status: opts.status } : {}),
        ...(opts.categoryCt ? { categoryCt: opts.categoryCt } : {}),
        ...(opts.officeId ? { officeId: opts.officeId } : {}),
      },
      search: opts.search,
      limit: opts.limit,
    });
    const filtered = items.filter(
      (it) =>
        (!opts.types || opts.types.length === 0 || opts.types.includes(it.type)) &&
        (!opts.statuses || opts.statuses.length === 0 || opts.statuses.includes(it.status)),
    );
    return { items: filtered, nextCursor: null, total: filtered.length };
  }
  const p = new URLSearchParams();
  const { types, statuses, ...scalar } = opts;
  for (const [k, v] of Object.entries(scalar)) {
    if (v !== undefined) p.set(k, String(v));
  }
  if (types && types.length > 0) p.set('types', types.join(','));
  if (statuses && statuses.length > 0) p.set('statuses', statuses.join(','));
  const qs = p.toString();
  return call(`/api/library${qs ? `?${qs}` : ''}`);
}

// ─── Bulk operations (Promise.allSettled — partial failures don't abort batch) ──

export interface BulkResult {
  updated: number;
  skipped: number;
  failed: { id: string; error: string }[];
}

export async function bulkPublishItems(ids: string[]): Promise<BulkResult> {
  const results = await Promise.allSettled(ids.map((id) => publishLibraryItem(id)));
  return results.reduce<BulkResult>(
    (acc, r, i) => {
      if (r.status === 'fulfilled') acc.updated++;
      else acc.failed.push({ id: ids[i] ?? '', error: (r.reason as Error)?.message ?? 'error' });
      return acc;
    },
    { updated: 0, skipped: 0, failed: [] },
  );
}

export async function bulkArchiveItems(ids: string[]): Promise<BulkResult> {
  const results = await Promise.allSettled(ids.map((id) => archiveLibraryItem(id)));
  return results.reduce<BulkResult>(
    (acc, r, i) => {
      if (r.status === 'fulfilled') acc.updated++;
      else acc.failed.push({ id: ids[i] ?? '', error: (r.reason as Error)?.message ?? 'error' });
      return acc;
    },
    { updated: 0, skipped: 0, failed: [] },
  );
}

export async function bulkTagItems(ids: string[], tags: string[]): Promise<BulkResult> {
  const results = await Promise.allSettled(
    ids.map((id) => updateLibraryItem(id, { tags })),
  );
  return results.reduce<BulkResult>(
    (acc, r, i) => {
      if (r.status === 'fulfilled') acc.updated++;
      else acc.failed.push({ id: ids[i] ?? '', error: (r.reason as Error)?.message ?? 'error' });
      return acc;
    },
    { updated: 0, skipped: 0, failed: [] },
  );
}

export async function getLibraryItem(id: string): Promise<LibraryItem> {
  if (selectBackend() === 'offline') {
    const item = await repoGetOne<LibraryItem>('library', id);
    if (!item) throw new ApiError(404, 'not_found');
    return item;
  }
  return call(`/api/library/${encodeURIComponent(id)}`);
}

export async function createLinkItem(input: CreateLinkInput): Promise<LibraryItem> {
  return call('/api/library', { method: 'POST', body: JSON.stringify(input) }, true);
}

export async function initFileUpload(input: UploadInitInput): Promise<UploadInitResult> {
  return call('/api/library/upload', { method: 'POST', body: JSON.stringify(input) }, true);
}

export async function confirmFileUpload(id: string): Promise<LibraryItem> {
  return call(`/api/library/upload/${encodeURIComponent(id)}/confirm`, { method: 'POST' }, true);
}

export async function updateLibraryItem(id: string, input: Partial<CreateLinkInput>): Promise<LibraryItem> {
  return call(`/api/library/${encodeURIComponent(id)}`, { method: 'PUT', body: JSON.stringify(input) }, true);
}

export async function publishLibraryItem(id: string): Promise<void> {
  return call(`/api/library/${encodeURIComponent(id)}/publish`, { method: 'POST' }, true);
}

export async function archiveLibraryItem(id: string): Promise<void> {
  return call(`/api/library/${encodeURIComponent(id)}/archive`, { method: 'POST' }, true);
}

export async function deleteLibraryItem(id: string): Promise<void> {
  return call(`/api/library/${encodeURIComponent(id)}`, { method: 'DELETE' }, true);
}

export async function getDownloadUrl(id: string): Promise<{ url: string; filename: string }> {
  return call(`/api/library/${encodeURIComponent(id)}/download`);
}

export async function logLibraryAccess(id: string, actionType: 'view' | 'download' | 'preview'): Promise<void> {
  return call(`/api/library/${encodeURIComponent(id)}/log`, { method: 'POST', body: JSON.stringify({ actionType }) }, false);
}

export async function listAttachments(entityType: string, entityId: string): Promise<Array<{ id: string; libraryId: string; note: string | null; createdAt: string }>> {
  return call(`/api/library/attachments?entityType=${encodeURIComponent(entityType)}&entityId=${encodeURIComponent(entityId)}`);
}

export async function attachToEntity(data: { libraryId: string; entityType: string; entityId: string; note?: string }): Promise<{ id: string }> {
  return call('/api/library/attachments', { method: 'POST', body: JSON.stringify(data) }, true);
}

export async function detachFromEntity(attachmentId: string): Promise<void> {
  return call(`/api/library/attachments/${encodeURIComponent(attachmentId)}`, { method: 'DELETE' }, true);
}

// ─── Multipart / resumable upload ─────────────────────────────────────────────

/**
 * Start a multipart/resumable upload. The server creates a draft `library`
 * row and an S3 `CreateMultipartUpload`, returning the session descriptor.
 */
export async function initMultipartUpload(input: MultipartInitInput): Promise<MultipartSession> {
  return call('/api/library/upload/multipart', { method: 'POST', body: JSON.stringify(input) }, true);
}

/**
 * Resume state for an in-flight multipart session: which parts have already
 * landed so the client can re-PUT only the missing ones.
 */
export async function getMultipartStatus(sessionId: string): Promise<MultipartStatus> {
  return call(`/api/library/upload/multipart/${encodeURIComponent(sessionId)}`);
}

/** Presign a single `UploadPart` URL for the given 1-based part number. */
export async function presignMultipartPart(
  sessionId: string,
  partNumber: number,
): Promise<MultipartPartUrl> {
  return call(
    `/api/library/upload/multipart/${encodeURIComponent(sessionId)}/part`,
    { method: 'POST', body: JSON.stringify({ partNumber }) },
    true,
  );
}

/** Finalize a multipart upload with the ETags collected from each part PUT. */
export async function completeMultipartUpload(
  sessionId: string,
  input: MultipartCompleteInput,
): Promise<LibraryItem> {
  return call(
    `/api/library/upload/multipart/${encodeURIComponent(sessionId)}/complete`,
    { method: 'POST', body: JSON.stringify(input) },
    true,
  );
}

/** Abort a multipart upload, releasing the partial S3 object. */
export async function abortMultipartUpload(sessionId: string): Promise<void> {
  return call(
    `/api/library/upload/multipart/${encodeURIComponent(sessionId)}/abort`,
    { method: 'POST' },
    true,
  );
}

// ─── Replace file on an existing item ─────────────────────────────────────────

/**
 * Initialize a single-PUT replace for an existing library item. The current
 * file is snapshotted as a prior `library_file_version` before the swap.
 * Returns the same shape as {@link initFileUpload}.
 */
export async function replaceFileInit(
  id: string,
  input: Pick<UploadInitInput, 'fileName' | 'fileMime' | 'fileSize'>,
): Promise<UploadInitResult> {
  return call(
    `/api/library/${encodeURIComponent(id)}/replace`,
    { method: 'POST', body: JSON.stringify(input) },
    true,
  );
}

// ─── QuickLink (public sharing) ───────────────────────────────────────────────

export interface QuickLinkResult {
  quickLink: string;
  url: string;
}

/**
 * Enable public sharing for a library item. The item must be published.
 * Returns the token slug and the full shareable URL.
 */
export async function enableQuickLink(id: string): Promise<QuickLinkResult> {
  return call(`/api/library/${encodeURIComponent(id)}/quick-link`, { method: 'POST' }, true);
}

/**
 * Revoke the public sharing link for a library item. The URL becomes
 * immediately inaccessible (returns 404) after this call.
 */
export async function disableQuickLink(id: string): Promise<void> {
  return call(`/api/library/${encodeURIComponent(id)}/quick-link`, { method: 'DELETE' }, true);
}

// ─── AI Insights & Chat ───────────────────────────────────────────────────────

export async function getRelatedItems(id: string): Promise<any> {
  return call(`/api/library/${encodeURIComponent(id)}/related`);
}

export async function askLibraryItemStream(id: string, messages: any[]): Promise<Response> {
  const headers: Record<string, string> = { 'content-type': 'application/json' };
  const c = readCookie('ga10_csrf');
  if (c) headers['x-csrf-token'] = c;
  
  return fetch(`/api/library/${encodeURIComponent(id)}/ask`, {
    method: 'POST',
    credentials: 'include',
    headers,
    body: JSON.stringify({ messages }),
  });
}

// ─── Versions & Progress ──────────────────────────────────────────────────────

export async function getLibraryVersions(id: string): Promise<any> {
  return call(`/api/library/${encodeURIComponent(id)}/versions`);
}

export async function restoreLibraryVersion(id: string, versionId: string): Promise<LibraryItem> {
  const res = await call<{ item: LibraryItem }>(
    `/api/library/${encodeURIComponent(id)}/versions/${encodeURIComponent(versionId)}/restore`,
    { method: 'POST' },
    true,
  );
  return res.item;
}

export async function saveLibraryProgress(id: string, payload: { progressPct: number; lastPosition: any }): Promise<void> {
  return call(
    `/api/library/${encodeURIComponent(id)}/progress`,
    { method: 'POST', body: JSON.stringify(payload) },
    true,
  );
}

export async function getLibraryAccessLog(id: string, cursor?: string): Promise<any> {
  const qs = cursor ? `?cursor=${encodeURIComponent(cursor)}` : '';
  return call(`/api/library/${encodeURIComponent(id)}/log${qs}`);
}

export async function getLibraryProgress(id: string): Promise<{ progressPct: number; lastPosition: { timestamp?: number } | null }> {
  return call(`/api/library/${encodeURIComponent(id)}/progress`);
}

// ─── Favorites ─────────────────────────────────────────────────────────────────

/** Star an item for the current user. Idempotent. */
export async function favoriteItem(id: string): Promise<{ favorited: boolean }> {
  return call(`/api/library/${encodeURIComponent(id)}/favorite`, { method: 'POST' }, true);
}

/** Un-star an item for the current user. Idempotent. */
export async function unfavoriteItem(id: string): Promise<{ favorited: boolean }> {
  return call(`/api/library/${encodeURIComponent(id)}/favorite`, { method: 'DELETE' }, true);
}

// ─── Statistics ────────────────────────────────────────────────────────────────

export interface DailyAccessCount {
  /** ISO date (YYYY-MM-DD, UTC). */
  date: string;
  views: number;
  downloads: number;
}

export interface LibraryStats {
  views: number;
  downloads: number;
  /** 0–100 normalized popularity. */
  popularity: number;
  /** Continuous 30-day access trend, ascending by date. */
  daily: DailyAccessCount[];
}

/** Real 30-day access statistics for the Statistics tab. */
export async function getLibraryStats(id: string): Promise<LibraryStats> {
  return call(`/api/library/${encodeURIComponent(id)}/stats`);
}

// ─── AI metadata suggestion + link metadata ──────────────────────────────────────

export interface SuggestMetadataInput {
  filename?: string;
  mime?: string;
  url?: string;
}

export interface MetadataSuggestion {
  name: string;
  category: string;
  tags: string[];
  summary: string;
}

/** AI-suggested name/category/tags/summary for a new file or link resource. */
export async function suggestMetadata(input: SuggestMetadataInput): Promise<MetadataSuggestion> {
  return call('/api/library/suggest', { method: 'POST', body: JSON.stringify(input) }, true);
}

export interface LinkMetadata {
  url: string;
  title: string | null;
  description: string | null;
  favicon: string | null;
  siteName: string | null;
}

/** Fetch OG/title/favicon metadata for an Add-link preview (SSRF-guarded server-side). */
export async function fetchLinkMetadata(url: string): Promise<LinkMetadata> {
  return call('/api/library/link-metadata', { method: 'POST', body: JSON.stringify({ url }) }, true);
}
