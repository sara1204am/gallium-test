/**
 * Typed client for `/api/translations/*`. CSRF header is added automatically
 * on mutations by reading the double-submit cookie set by the auth flow.
 *
 * Phase 2 — Translation Manager rebuild.
 */
import { repoGetMany, repoGetOne } from '@/lib/data/repo-helpers';
import { selectBackend } from '@/lib/data/selector';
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

/**
 * P0-3 (auth timing): immediately after login the access cookie (`ga10_token`)
 * can momentarily be unreadable by the server when the very first
 * `/api/translations/*` request races the Set-Cookie propagation, yielding a
 * 401 `token_missing` that succeeds on a second attempt. We apply a single,
 * silent, contained retry here (after a short backoff) instead of touching the
 * shared global auth client — the root cause is cookie propagation timing, not
 * a bug in the auth infra, so a module-local retry is the minimal safe fix.
 */
const AUTH_RETRY_DELAY_MS = 250;

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function rawCall<T>(path: string, opts: CallOptions): Promise<T> {
  const headers: Record<string, string> = {
    'content-type': 'application/json',
    ...(opts.headers ?? {}),
  };
  const csrf = readCookie('ga10_csrf');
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

async function call<T>(path: string, opts: CallOptions = {}): Promise<T> {
  try {
    return await rawCall<T>(path, opts);
  } catch (e) {
    // Single silent retry only for the post-login `token_missing` race.
    if (e instanceof ApiError && e.status === 401 && e.code === 'token_missing') {
      await delay(AUTH_RETRY_DELAY_MS);
      return rawCall<T>(path, opts);
    }
    throw e;
  }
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
  needsReview?: boolean;
  needsReviewLang?: string;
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

// DATA-008: `translationKey` (with its embedded `translationValue`s in
// `ApiKey.values`) is a USEFUL read-only-cache entity. Reads route through
// `dataRepository` — online to `/api/translations/keys`, offline to the
// translationKey syncSnapshot. Server-side filters (namespace/status/missingLang)
// degrade to the cached set offline; basic search is applied in-memory.
export async function listKeys(params: ListKeysParams = {}): Promise<ListKeysResponse> {
  if (selectBackend() === 'offline') {
    const keys = await repoGetMany<ApiKey>('translationKey', {
      where: {
        ...(params.namespace ? { namespace: params.namespace } : {}),
      },
      search: params.search,
    });
    return {
      keys,
      total: keys.length,
      page: params.page ?? 1,
      pageSize: params.pageSize ?? keys.length,
    };
  }
  return call<ListKeysResponse>('/api/translations/keys', { query: params as Record<string, string | number | boolean | undefined | null> });
}

export async function getKey(id: string): Promise<ApiKey> {
  if (selectBackend() === 'offline') {
    const row = await repoGetOne<ApiKey>('translationKey', id);
    if (!row) throw new ApiError(404, 'not_found');
    return row;
  }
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
  const csrf = readCookie('ga10_csrf');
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

// ─── AI (Phase 3) ────────────────────────────────────────────────────────────

export interface AIGenerateOneResponse {
  translation: string;
  confidence: number;
  notes: string;
  model: string;
}

export interface AIGenerateBatchResponse {
  batchId: string;
  jobId: string;
  count: number;
}

export interface AISuggestVariant {
  translation: string;
  confidence: number;
  notes: string;
}

export interface AISuggestResponse {
  formal: AISuggestVariant;
  neutral: AISuggestVariant;
  colloquial: AISuggestVariant;
  model: string;
}

export interface AIValidateMessage {
  severity: 'error' | 'warn' | 'info';
  message: string;
  lang?: string;
  suggestion?: string;
}

export interface AIValidateResponse {
  messages: AIValidateMessage[];
  model: string;
}

export interface AIJobStatus {
  jobId: string | null;
  state: string;
  progress: number;
  kind?: string;
  batchId: string | null;
  finishedOn: number | null;
  failedReason: string | null;
}

export interface AIBulkReviewItem {
  id: string;
  keyId: string;
  keyPath: string;
  lang: string;
  value: string;
  confidence: number;
  notes: string;
  model: string;
}

export interface AIBulkReviewBatch {
  batchId: string;
  createdAt: string;
  createdBy: string;
  items: AIBulkReviewItem[];
}

export interface AISharedCandidates {
  batchId: string;
  createdAt: string;
  nearIdentical: Array<{ value: string; keyPaths: string[]; confidence: number }>;
  semantic: Array<{ representative: string; keyPaths: string[]; confidence: number }>;
}

export interface AIMergePair {
  incoming: string;
  existing: string;
  confidence: number;
  rationale: string;
}

export interface AINamespaceSuggestion {
  namespace: string;
  confidence: number;
  reasoning: string;
}

export interface AIExplainKey {
  probableLocation: string;
  toneGuidance: string;
  translationNotes: string;
  siblings: string[];
  model: string;
}

export class AIConfigurationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'AIConfigurationError';
  }
}

async function aiCall<T>(path: string, opts: CallOptions = {}): Promise<T> {
  try {
    return await call<T>(path, opts);
  } catch (e) {
    if (e instanceof ApiError && e.status === 503 && e.code === 'ai_not_configured') {
      throw new AIConfigurationError('ANTHROPIC_API_KEY is not set');
    }
    throw e;
  }
}

export function aiGenerateOne(body: {
  keyId: string;
  targetLang: string;
}): Promise<AIGenerateOneResponse> {
  return aiCall('/api/translations/ai/generate-one', { method: 'POST', body });
}

export function aiGenerateBatch(body: {
  keyIds: string[];
  targetLangs: string[];
}): Promise<AIGenerateBatchResponse> {
  return aiCall('/api/translations/ai/generate', { method: 'POST', body });
}

export function aiSuggest(body: { keyId: string; targetLang: string }): Promise<AISuggestResponse> {
  return aiCall('/api/translations/ai/suggest', { method: 'POST', body });
}

export function aiValidate(body: { keyId: string }): Promise<AIValidateResponse> {
  return aiCall('/api/translations/ai/validate', { method: 'POST', body });
}

export function aiDetectShared(): Promise<{ batchId: string; jobId: string }> {
  return aiCall('/api/translations/ai/detect-shared', { method: 'POST', body: {} });
}

export function aiMergeSuggest(body: {
  incoming: Array<{ keyPath: string; value: string }>;
}): Promise<{ pairs: AIMergePair[]; model: string }> {
  return aiCall('/api/translations/ai/merge-suggest', { method: 'POST', body });
}

export function aiCheckPlaceholders(): Promise<{ batchId: string; jobId: string }> {
  return aiCall('/api/translations/ai/check-placeholders', { method: 'POST', body: {} });
}

export function aiCheckPlaceholdersLatest(): Promise<{
  report: {
    id: string;
    checkType: string;
    results: unknown;
    summary: unknown;
    ranAt: string;
    ranBy: string | null;
  } | null;
}> {
  return call('/api/translations/ai/check-placeholders');
}

export function aiCheckLengths(signal?: AbortSignal): Promise<{
  issues: Array<{
    keyPath: string;
    keyId: string;
    lang: string;
    ratio: number;
    severity: 'warn' | 'error';
    inferredUiType: string;
  }>;
  totalAnalyzed: number;
  reportId: string;
}> {
  return aiCall('/api/translations/ai/check-lengths', { method: 'POST', body: {}, signal });
}

export function aiCheckGlossary(): Promise<{
  deviations: Array<{
    term: string;
    expected: string;
    found: string;
    severity: 'error' | 'warn';
    keyPath: string;
    lang: string;
  }>;
  totalEntries: number;
  reportId: string;
}> {
  return aiCall('/api/translations/ai/check-glossary', { method: 'POST', body: {} });
}

export function aiCheckTone(lang: string): Promise<{ batchId: string; jobId: string }> {
  return aiCall(`/api/translations/ai/check-tone/${encodeURIComponent(lang)}`, {
    method: 'POST',
    body: {},
  });
}

export function aiRunAllChecks(): Promise<{ batchId: string; jobId: string }> {
  return aiCall('/api/translations/ai/run-all-checks', { method: 'POST', body: {} });
}

export function aiSuggestDescription(body: {
  keyPath: string;
  value: string;
}): Promise<{ description: string; model: string }> {
  return aiCall('/api/translations/ai/suggest-description', { method: 'POST', body });
}

export function aiSuggestNamespace(body: {
  keyPath: string;
  value: string;
}): Promise<{ suggestions: AINamespaceSuggestion[]; model: string }> {
  return aiCall('/api/translations/ai/suggest-namespace', { method: 'POST', body });
}

export function aiExplainKey(keyId: string): Promise<AIExplainKey> {
  return aiCall(`/api/translations/ai/explain-key/${encodeURIComponent(keyId)}`, {
    method: 'POST',
    body: {},
  });
}

export function aiGetJob(jobId: string): Promise<AIJobStatus> {
  return call(`/api/translations/ai/jobs/${encodeURIComponent(jobId)}`);
}

export function aiGetBulkReview(batchId: string): Promise<AIBulkReviewBatch> {
  return call(`/api/translations/ai/bulk-review/${encodeURIComponent(batchId)}`);
}

export function aiApplyBulkReview(
  batchId: string,
  approvedIds: string[],
): Promise<{ applied: number; skipped: number }> {
  return call(`/api/translations/ai/bulk-review/${encodeURIComponent(batchId)}`, {
    method: 'POST',
    body: { approvedIds },
  });
}

export function aiGetSharedCandidates(batchId: string): Promise<AISharedCandidates> {
  return call(`/api/translations/ai/shared-candidates/${encodeURIComponent(batchId)}`);
}

// ─── Settings — Phase 4 helpers ──────────────────────────────────────────────

export function rerunBootstrap(): Promise<{
  languages: number;
  keys: number;
  values: number;
  versionId: string;
  reset: boolean;
}> {
  return call('/api/translations/settings/rerun-bootstrap', { method: 'POST', body: {} });
}

// ─── Glossary (Phase 4) ──────────────────────────────────────────────────────

export interface GlossaryEntry {
  id: string;
  term: string;
  description: string | null;
  isMandatory: boolean;
  translations: Record<string, string>;
  createdAt: string;
  updatedAt: string;
}

export interface GlossaryBuildCandidate {
  id: string;
  term: string;
  description: string;
  translations: Record<string, string>;
  occurrences: string[];
}

export interface GlossaryBuildBatch {
  batchId: string;
  createdAt: string;
  createdBy: string;
  candidates: GlossaryBuildCandidate[];
}

export function listGlossary(): Promise<{ entries: GlossaryEntry[] }> {
  return call('/api/translations/glossary');
}

export function createGlossaryEntry(body: {
  term: string;
  description?: string | null;
  isMandatory?: boolean;
  translations?: Record<string, string>;
}): Promise<GlossaryEntry> {
  return call('/api/translations/glossary', { method: 'POST', body });
}

export function updateGlossaryEntry(
  id: string,
  body: Partial<{
    term: string;
    description: string | null;
    isMandatory: boolean;
    translations: Record<string, string>;
  }>,
): Promise<GlossaryEntry> {
  return call(`/api/translations/glossary/${encodeURIComponent(id)}`, { method: 'PATCH', body });
}

export function deleteGlossaryEntry(id: string): Promise<{ ok: true }> {
  return call(`/api/translations/glossary/${encodeURIComponent(id)}`, { method: 'DELETE' });
}

export function aiBuildGlossary(): Promise<{ batchId: string; jobId: string }> {
  return aiCall('/api/translations/glossary/ai-build', { method: 'POST', body: {} });
}

export function getGlossaryBuildBatch(batchId: string): Promise<GlossaryBuildBatch> {
  return call(`/api/translations/glossary/ai-build/${encodeURIComponent(batchId)}`);
}

export function applyGlossaryBuildBatch(
  batchId: string,
  approvedIds: string[],
): Promise<{ applied: number; skipped: number }> {
  return call(`/api/translations/glossary/ai-build/${encodeURIComponent(batchId)}`, {
    method: 'POST',
    body: { approvedIds },
  });
}

// ─── AI Reports (Phase 4) ────────────────────────────────────────────────────

export interface AIReportRow {
  id: string;
  checkType: string;
  results: unknown;
  summary: unknown;
  ranAt: string;
  ranBy: string | null;
}

export function listAIReports(): Promise<{ reports: AIReportRow[] }> {
  return call('/api/translations/ai-reports');
}

export function getAIReport(id: string): Promise<AIReportRow> {
  return call(`/api/translations/ai-reports/${encodeURIComponent(id)}`);
}

export function runAIReport(checkType: string): Promise<{
  kind: 'async' | 'sync';
  jobId?: string;
  batchId?: string;
  reportId?: string;
}> {
  return aiCall(`/api/translations/ai-reports/run/${encodeURIComponent(checkType)}`, {
    method: 'POST',
    body: {},
  });
}

// ── Docs ────────────────────────────────────────────────────────────────────
export interface TranslationDoc {
  id: string;
  title: string;
  body: string;
}

export function listTranslationDocs(): Promise<{ docs: TranslationDoc[] }> {
  return call('/api/translations/docs');
}
