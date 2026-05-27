/**
 * Typed client for `/api/translations/*`. CSRF header is added automatically
 * on mutations by reading the double-submit cookie set by the auth flow.
 *
 * Phase 2 — Translation Manager rebuild.
 */
import { ApiError } from './auth';

function readCookie(name: string): string | null {
  if (typeof document === 'undefined') return null;
  for (const part of document.cookie.split(';')) {
    const [k, ...rest] = part.trim().split('=');
    if (k === name) return decodeURIComponent(rest.join('='));
  }
  return null;
}

interface CallOptions extends Omit<RequestInit, 'body' | 'headers'> {
  query?: Record<string, string | number | boolean | undefined | null>;
  body?: unknown;
  headers?: Record<string, string>;
  raw?: boolean;
}

async function call<T>(path: string, opts: CallOptions = {}): Promise<T> {
  const headers: Record<string, string> = {
    'content-type': 'application/json',
    ...(opts.headers ?? {}),
  };
  const csrf = readCookie('zn45_csrf');
  if (csrf) headers['x-csrf-token'] = csrf;

  let url = path;
  if (opts.query) {
    const params = new URLSearchParams();
    for (const [k, v] of Object.entries(opts.query)) {
      if (v === undefined || v === null) continue;
      params.set(k, String(v));
    }
    const qs = params.toString();
    if (qs) url += (path.includes('?') ? '&' : '?') + qs;
  }

  const { body: _body, query: _query, headers: _h, raw: _raw, ...rest } = opts;
  const init: RequestInit = {
    ...rest,
    credentials: 'include',
    headers,
  };
  if (opts.body !== undefined) {
    init.body = typeof opts.body === 'string' ? opts.body : JSON.stringify(opts.body);
  }

  const res = await fetch(url, init);
  if (opts.raw) return res as unknown as T;
  let body: unknown = null;
  const text = await res.text();
  if (text) {
    try {
      body = JSON.parse(text);
    } catch {
      body = text;
    }
  }
  if (!res.ok) {
    const err = (body as { error?: { code?: string; details?: unknown } } | null)?.error;
    throw new ApiError(res.status, err?.code ?? 'http_error', err?.details);
  }
  return body as T;
}

// ─── Types (mirror server DTOs) ──────────────────────────────────────────────

export type KeyStatusLabel = 'Complete' | 'Incomplete' | 'Draft' | 'Orphaned';

export interface ApiKeyValue {
  value: string;
  status: 'DRAFT' | 'PUBLISHED';
  isAiGenerated: boolean;
  aiConfidence: number | null;
  needsReview: boolean;
}

export interface ApiKey {
  id: string;
  keyPath: string;
  code: string;
  namespace: string;
  description: string | null;
  status: KeyStatusLabel;
  isShared: boolean;
  isOrphaned: boolean;
  sharedGroup: string | null;
  values: Record<string, ApiKeyValue>;
}

export interface ListKeysResponse {
  keys: ApiKey[];
  total: number;
  page: number;
  pageSize: number;
}

export interface ListKeysParams {
  page?: number;
  pageSize?: number;
  search?: string;
  namespace?: string;
  status?: 'all' | KeyStatusLabel;
  missingLang?: string;
  orphaned?: boolean;
}

export interface LanguageRow {
  id: string;
  code: string;
  name: string;
  flag: string | null;
  isBase: boolean;
  isActive: boolean;
  createdAt: string;
}

export interface ListVersionsResponse {
  versions: Array<{
    id: string;
    versionNumber: number;
    label: string | null;
    status: 'DRAFT' | 'PUBLISHED';
    publishedAt: string | null;
    publishedBy: string | null;
    keyCount: number;
    syncStatus: 'PENDING' | 'IN_PROGRESS' | 'COMPLETED' | 'FAILED';
    syncError: string | null;
    createdAt: string;
  }>;
}

export interface DiffSummary {
  newKeys: number;
  modifiedKeys: number;
  deletedKeys: number;
  samples: Array<{ keyPath: string; lang: string; before: string | null; after: string }>;
}

export interface NotificationsResponse {
  items: Array<{
    id: string;
    type: string;
    message: string;
    isRead: boolean;
    metadata: unknown;
    createdAt: string;
  }>;
  unread: number;
}

export interface ImportAnalysis {
  files: Array<{ lang: string; total: number }>;
  newKeys: Array<{ keyPath: string; lang: string; current: string | null; incoming: string }>;
  modified: Array<{ keyPath: string; lang: string; current: string | null; incoming: string }>;
  unchanged: number;
  possibleDuplicates: Array<{ keyPath: string; lang: string; current: string | null; incoming: string }>;
}

export interface SharedGroupRow {
  id: string;
  name: string;
  description: string | null;
  keyCount: number;
}

// ─── Keys ────────────────────────────────────────────────────────────────────

export function listKeys(params: ListKeysParams = {}): Promise<ListKeysResponse> {
  return call<ListKeysResponse>('/api/translations/keys', { query: params as Record<string, string | number | boolean | undefined | null> });
}

export function getKey(id: string): Promise<ApiKey> {
  return call<ApiKey>(`/api/translations/keys/${id}`);
}

export function createKey(body: {
  keyPath: string;
  code?: string;
  description?: string | null;
  isShared?: boolean;
  groupId?: string | null;
  values: Record<string, { value: string }>;
}): Promise<ApiKey> {
  return call<ApiKey>('/api/translations/keys', { method: 'POST', body });
}

export function updateKey(id: string, body: Partial<Parameters<typeof createKey>[0]>): Promise<ApiKey> {
  return call<ApiKey>(`/api/translations/keys/${id}`, { method: 'PUT', body });
}

export function deleteKey(id: string): Promise<{ ok: true }> {
  return call(`/api/translations/keys/${id}`, { method: 'DELETE' });
}

export function bulkDeleteKeys(ids: string[]): Promise<{ deleted: number }> {
  return call('/api/translations/keys/bulk-delete', { method: 'POST', body: { ids } });
}

export function checkUnique(query: { keyPath?: string; code?: string; excludeId?: string }): Promise<{
  keyPathTaken: boolean;
  codeTaken: boolean;
}> {
  return call('/api/translations/keys/check-unique', { query });
}

// ─── Languages ───────────────────────────────────────────────────────────────

export interface LanguageCoverageRow {
  language: LanguageRow;
  total: number;
  complete: number;
  draft: number;
  coverage: number;
}

export function listLanguages(): Promise<{ languages: LanguageCoverageRow[] }> {
  return call('/api/translations/languages');
}

export function addLanguage(body: { code: string; name: string; flag?: string | null }): Promise<LanguageRow> {
  return call('/api/translations/languages', { method: 'POST', body });
}

export function patchLanguage(
  id: string,
  body: { isActive?: boolean; name?: string; flag?: string | null },
): Promise<LanguageRow> {
  return call(`/api/translations/languages/${id}`, { method: 'PATCH', body });
}

export function deleteLanguage(id: string): Promise<{ ok: true }> {
  return call(`/api/translations/languages/${id}`, { method: 'DELETE' });
}

// ─── Versions ────────────────────────────────────────────────────────────────

export function listVersions(): Promise<ListVersionsResponse> {
  return call('/api/translations/versions');
}

export function publishVersion(body: { label?: string | null } = {}): Promise<{ id: string; versionNumber: number }> {
  return call('/api/translations/versions/publish', { method: 'POST', body });
}

export function getVersionDiff(): Promise<DiffSummary> {
  return call('/api/translations/versions/diff');
}

export function restoreVersion(id: string): Promise<{ ok: true }> {
  return call(`/api/translations/versions/${id}/restore`, { method: 'POST' });
}

export function retryVersionSync(id: string): Promise<{ ok: true }> {
  return call(`/api/translations/versions/${id}/retry-sync`, { method: 'POST' });
}

// ─── History ─────────────────────────────────────────────────────────────────

export interface HistoryRow {
  id: string;
  date: string;
  keyId: string;
  keyPath: string | null;
  language: string | null;
  languageCode: string | null;
  previousValue: string | null;
  newValue: string | null;
  changedBy: string;
  changeType: 'CREATE' | 'UPDATE' | 'DELETE' | 'IMPORT' | 'AI_GENERATED' | 'REVERT' | 'PUBLISH' | 'RESTORE';
  versionId: string | null;
}

export function listHistory(query: {
  page?: number;
  pageSize?: number;
  keyId?: string;
  languageCode?: string;
  changeType?: HistoryRow['changeType'];
  dateFrom?: string;
  dateTo?: string;
} = {}): Promise<{ rows: HistoryRow[]; total: number; page: number; pageSize: number }> {
  return call('/api/translations/history', { query });
}

export function revertHistory(id: string): Promise<{ ok: true }> {
  return call(`/api/translations/history/${id}/revert`, { method: 'POST' });
}

// ─── Import / Export / Sync ──────────────────────────────────────────────────

export async function importAnalyze(files: File[]): Promise<ImportAnalysis> {
  const form = new FormData();
  for (const f of files) form.append(f.name, f);
  const headers: Record<string, string> = {};
  const csrf = readCookie('zn45_csrf');
  if (csrf) headers['x-csrf-token'] = csrf;
  const res = await fetch('/api/translations/import', {
    method: 'POST',
    credentials: 'include',
    headers,
    body: form,
  });
  if (!res.ok) {
    const err = (await res.json().catch(() => ({}))) as { error?: { code?: string } };
    throw new ApiError(res.status, err.error?.code ?? 'http_error');
  }
  return (await res.json()) as ImportAnalysis;
}

export function importConfirm(body: {
  files: Array<{ lang: string; json: unknown }>;
  apply: { newKeys: boolean; modified: boolean };
}): Promise<{ keysCreated: number; valuesWritten: number }> {
  return call('/api/translations/import/confirm', { method: 'POST', body });
}

export async function downloadExport(opts: {
  status?: 'draft' | 'published';
  format?: 'single' | 'zip';
  lang?: string;
}): Promise<{ blob: Blob; filename: string }> {
  const params = new URLSearchParams();
  for (const [k, v] of Object.entries(opts)) if (v !== undefined) params.set(k, String(v));
  const res = await fetch(`/api/translations/export?${params.toString()}`, {
    credentials: 'include',
  });
  if (!res.ok) {
    throw new ApiError(res.status, 'export_failed');
  }
  const disp = res.headers.get('content-disposition') ?? '';
  const match = /filename="?([^"]+)"?/.exec(disp);
  const filename = match?.[1] ?? `translations-${Date.now()}.json`;
  return { blob: await res.blob(), filename };
}

export function reloadFromSource(): Promise<{
  newKeys: number;
  draftedValues: number;
  orphaned: number;
  unorphaned: number;
  skipped: number;
}> {
  return call('/api/translations/sync', { method: 'POST' });
}

// ─── Shared groups ───────────────────────────────────────────────────────────

export function listSharedGroups(): Promise<{ groups: SharedGroupRow[] }> {
  return call('/api/translations/shared/groups');
}

export function listSharedWithKeys(): Promise<{ groups: Array<{ id: string; name: string; description: string | null; keys: ApiKey[] }> }> {
  return call('/api/translations/shared');
}

export function createGroup(body: { name: string; description?: string | null }): Promise<SharedGroupRow> {
  return call('/api/translations/shared/groups', { method: 'POST', body });
}

export function patchGroup(
  id: string,
  body: { name?: string; description?: string | null },
): Promise<SharedGroupRow> {
  return call(`/api/translations/shared/groups/${id}`, { method: 'PATCH', body });
}

export function deleteGroup(id: string): Promise<{ ok: true }> {
  return call(`/api/translations/shared/groups/${id}`, { method: 'DELETE' });
}

export function assignKeysToGroup(groupId: string, keyIds: string[]): Promise<unknown> {
  return call(`/api/translations/shared/groups/${groupId}/keys`, { method: 'POST', body: { keyIds } });
}

// ─── Notifications ───────────────────────────────────────────────────────────

export function listNotifications(): Promise<NotificationsResponse> {
  return call('/api/translations/notifications');
}

export function markAllNotificationsRead(): Promise<{ updated: number }> {
  return call('/api/translations/notifications/read-all', { method: 'PATCH' });
}

// ─── Settings ────────────────────────────────────────────────────────────────

export interface TranslationSettings {
  id: string;
  baseLanguage: string;
  appContext: string | null;
  aiModel: string;
  appPreviewUrl: string | null;
  previewQueryParam: string;
  bootstrapCompleted: boolean;
}

export function getSettings(): Promise<TranslationSettings> {
  return call('/api/translations/settings');
}

export function updateSettings(body: Partial<{
  appContext: string | null;
  aiModel: string;
  appPreviewUrl: string | null;
  previewQueryParam: string;
}>): Promise<TranslationSettings> {
  return call('/api/translations/settings', { method: 'PATCH', body });
}
