// Client wrappers for /api/dms/*. All require an active session — cookies
// are attached automatically (`credentials: 'include'`). Mutations echo
// the ga10_csrf cookie back in X-CSRF-Token.
import { ApiError } from './auth';
import { createListFetcher } from './create-list-fetcher';

function readCookie(name: string): string | null {
  if (typeof document === 'undefined') return null;
  for (const part of document.cookie.split(';')) {
    const [k, ...rest] = part.trim().split('=');
    if (k === name) return decodeURIComponent(rest.join('='));
  }
  return null;
}

async function call<T>(path: string, init: RequestInit = {}, opts: { csrf?: boolean } = {}): Promise<T> {
  const headers: Record<string, string> = {
    'content-type': 'application/json',
    ...(init.headers as Record<string, string> | undefined),
  };
  if (opts.csrf) {
    const c = readCookie('ga10_csrf');
    if (c) headers['x-csrf-token'] = c;
  }
  const res = await fetch(path, { ...init, credentials: 'include', headers });
  let body: unknown = null;
  const text = await res.text();
  if (text) {
    try { body = JSON.parse(text); } catch { body = text; }
  }
  if (!res.ok) {
    const err = (body as { error?: { code?: string; details?: unknown } } | null)?.error;
    throw new ApiError(res.status, err?.code ?? 'http_error', err?.details);
  }
  return body as T;
}

export interface DmsListItem {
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

export interface DmsList {
  items: DmsListItem[];
  total: number;
  nextCursor?: string;
}

export interface DmsSummary {
  total: number;
  last7Days: number;
  byCategory: Array<{ category: string; count: number }>;
}

export interface DownloadInfo {
  url: string;
  expiresInSec: number;
  fileName: string;
  fileMime: string | null;
}

export interface ListDocumentsOpts {
  category?: string;
  model?: string;
  modelId?: string;
  limit?: number;
  cursor?: string;
  search?: string;
  sort?: string; // "field:dir" — e.g. "name:asc"
  /** Advanced FilterBuilder groups, base64(JSON) — translated server-side. */
  filter?: string;
}

/**
 * List documents via the shared list-fetcher (`/api/dms`). The DataBrowser uses
 * this through `makeFetchData`; it returns the normalized `{ rows, nextCursor,
 * total }` envelope. Advanced filter groups (`filter`) are translated server-side.
 */
export const listDms = createListFetcher<DmsListItem, ListDocumentsOpts>({
  endpoint: '/api/dms',
  listKey: 'rows',
});

/**
 * Legacy `{ items }` envelope wrapper around `/api/dms`, kept for callers that
 * pre-date the toolkit migration (upload/edit dialogs, beneficiary documents
 * tab). Delegates to the shared fetcher and re-maps `rows → items`.
 */
export async function listDocuments(opts: ListDocumentsOpts = {}): Promise<DmsList> {
  const { rows, total, nextCursor } = await listDms(opts);
  return { items: rows, total, nextCursor };
}

export interface BulkDeleteResult {
  deleted: string[];
  failed: { id: string; error: string }[];
}

export async function bulkDeleteDocuments(ids: string[]): Promise<BulkDeleteResult> {
  return call(
    '/api/dms/bulk',
    { method: 'POST', body: JSON.stringify({ action: 'delete', ids }) },
    { csrf: true },
  );
}

export async function getDownload(id: string): Promise<DownloadInfo> {
  return call(`/api/dms/${encodeURIComponent(id)}/download`, { method: 'GET' });
}

export async function fetchSummary(): Promise<DmsSummary> {
  return call('/api/dms/summary', { method: 'GET' });
}

export interface DmsDetail extends DmsListItem {
  filePath: string;
  softDelete: boolean;
}

export async function getDocument(id: string): Promise<DmsDetail> {
  return call(`/api/dms/${encodeURIComponent(id)}`, { method: 'GET' });
}

export async function deleteDocument(id: string): Promise<{ id: string }> {
  return call(`/api/dms/${encodeURIComponent(id)}`, { method: 'DELETE' }, { csrf: true });
}

export async function restoreDocument(id: string): Promise<{ id: string }> {
  return call(`/api/dms/${encodeURIComponent(id)}/restore`, { method: 'POST', body: '{}' }, { csrf: true });
}

// ─── Upload (3-step flow: init → PUT → confirm) ──────────────────────────────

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

export async function initUpload(input: InitUploadInput): Promise<InitUploadResult> {
  return call('/api/dms', { method: 'POST', body: JSON.stringify(input) }, { csrf: true });
}

export async function confirmUpload(id: string): Promise<{ id: string; status: 'uploaded' }> {
  return call(`/api/dms/${encodeURIComponent(id)}/confirm`, { method: 'POST' }, { csrf: true });
}

// ─── Metadata edit ───────────────────────────────────────────────────────────

export interface UpdateDocumentInput {
  name?: string;
  description?: string | null;
  categoryCt?: string | null;
  tags?: string[];
}

export async function updateDocument(id: string, input: UpdateDocumentInput): Promise<DmsDetail> {
  return call(
    `/api/dms/${encodeURIComponent(id)}`,
    { method: 'PATCH', body: JSON.stringify(input) },
    { csrf: true },
  );
}

// ─── Version history ─────────────────────────────────────────────────────────

export interface DmsVersion {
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

export async function listVersions(id: string): Promise<{ items: DmsVersion[] }> {
  return call(`/api/dms/${encodeURIComponent(id)}/versions`, { method: 'GET' });
}

export async function getVersionDownload(id: string, versionId: string): Promise<DownloadInfo> {
  return call(
    `/api/dms/${encodeURIComponent(id)}/versions/${encodeURIComponent(versionId)}/download`,
    { method: 'GET' },
  );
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
  id: string,
  input: { fileName: string; fileMime: string; fileSize: number },
): Promise<InitVersionUploadResult> {
  return call(
    `/api/dms/${encodeURIComponent(id)}/versions`,
    { method: 'POST', body: JSON.stringify(input) },
    { csrf: true },
  );
}

export async function confirmVersionUpload(
  id: string,
  versionId: string,
): Promise<{ id: string; version: number; scanStatus: 'CLEAN' | 'INFECTED' }> {
  return call(
    `/api/dms/${encodeURIComponent(id)}/versions/${encodeURIComponent(versionId)}/confirm`,
    { method: 'POST' },
    { csrf: true },
  );
}

/**
 * Upload a replacement file as a new version: init → PUT to MinIO → confirm.
 * Mirrors `uploadFile`. Throws ApiError on any step.
 */
export async function uploadNewVersion(
  id: string,
  file: File,
): Promise<{ id: string; version: number; scanStatus: 'CLEAN' | 'INFECTED' }> {
  const init = await initVersionUpload(id, {
    fileName: file.name,
    fileMime: file.type || 'application/octet-stream',
    fileSize: file.size,
  });

  const putRes = await fetch(init.uploadUrl, {
    method: 'PUT',
    body: file,
    headers: init.requiredHeaders,
  });
  if (!putRes.ok) {
    throw new ApiError(putRes.status, 'upload_put_failed', await putRes.text().catch(() => ''));
  }

  return confirmVersionUpload(id, init.versionId);
}

/**
 * Full 3-step upload: init → PUT to MinIO → confirm. Throws ApiError on any
 * step. Re-throws the raw fetch error on PUT failures so callers can show
 * "network failed" vs API errors distinctly.
 */
export async function uploadFile(file: File, meta: { name: string; categoryCt?: string; description?: string }): Promise<DmsListItem | { id: string }> {
  const init = await initUpload({
    name: meta.name,
    fileName: file.name,
    fileMime: file.type || 'application/octet-stream',
    fileSize: file.size,
    categoryCt: meta.categoryCt,
    description: meta.description,
  });

  const putRes = await fetch(init.uploadUrl, {
    method: 'PUT',
    body: file,
    headers: init.requiredHeaders,
  });
  if (!putRes.ok) {
    throw new ApiError(putRes.status, 'upload_put_failed', await putRes.text().catch(() => ''));
  }

  return confirmUpload(init.id);
}
