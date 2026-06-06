import type {
  DataImportAiSettings,
  DataImportErrorExplanation,
  DataImportQualityReport,
  DataImportRowError,
  DataImportRowResult,
  DataImportValidationReport,
  DuplicateStrategy,
  FileEncoding,
  FileFormat,
  ImportLevel,
  ImportParentChildDef,
} from '@ga10/shared/schemas/import-registry';
import { ApiError } from './client';

export { ApiError };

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
  if (text) {
    try { body = JSON.parse(text); } catch { body = text; }
  }
  if (!res.ok) {
    const err = (body as { error?: { code?: string } } | null)?.error;
    throw new ApiError(res.status, err?.code ?? 'http_error');
  }
  return body as T;
}

export function getCsrfToken(): string | null {
  return readCookie('ga10_csrf');
}

export interface ImportFieldDef {
  name: string;
  label: string;
  type: 'string' | 'number' | 'date' | 'boolean';
  required?: boolean;
  unique?: boolean;
  helpText?: string;
}

export interface ImportEntityDef {
  entityType: string;
  label: string;
  description?: string;
  fields: ImportFieldDef[];
}

export interface ImportBatchSummary {
  id: string;
  userId: string;
  officeId: string | null;
  entityType: string;
  parentEntityType: string | null;
  childEntityType: string | null;
  level: ImportLevel;
  fileName: string;
  status: string;
  validationStatus: 'PENDING' | 'VALIDATED' | 'FAILED';
  duplicateStrategy: DuplicateStrategy;
  totalRows: number;
  importedCount: number;
  failedCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface ImportBatchDetail extends ImportBatchSummary {
  fileKeyParent: string | null;
  fileKeyChild: string | null;
  mapping: Record<string, string> | null;
  childMapping: Record<string, string> | null;
  upsertKey: string | null;
  jobId: string | null;
  validationErrors: DataImportRowError[] | null;
  rows: DataImportRowResult[] | null;
  diff: Array<{
    rowId: string;
    rowIndex: number;
    entityId: string | null;
    diff: Record<string, { from: unknown; to: unknown }>;
  }> | null;
}

export interface UploadBatchInput {
  file: File;
  entityType: string;
  level?: ImportLevel;
  parentEntityType?: string;
  childEntityType?: string;
  fileKeyParent?: string;
  fileKeyChild?: string;
  encoding?: FileEncoding;
  officeId?: string;
}

export interface UploadBatchResult {
  batchId: string;
  level: ImportLevel;
  parentEntityType: string | null;
  childEntityType: string | null;
  columns: string[];
  mapping: Record<string, string>;
  totalRows: number;
  previewRows: Array<Record<string, string>>;
  entityType: string;
  entityFields: string[];
}

export interface ValidateBatchResult {
  batchId: string;
  jobId: string;
  status: 'VALIDATING';
}

export interface ConfirmBatchInput {
  mapping: Record<string, string>;
  upsertKey?: string;
  childMapping?: Record<string, string>;
  duplicateStrategy?: DuplicateStrategy;
}

export interface ConfirmBatchResult {
  batchId: string;
  jobId: string;
  status: 'QUEUED';
}

export interface RollbackBatchResult {
  batchId: string;
  restoredCount: number;
  deletedCount: number;
}

export interface ImportTemplate {
  id: string;
  ownerId: string;
  name: string;
  entityType: string;
  level: ImportLevel;
  parentMapping: Record<string, string> | null;
  childMapping: Record<string, string> | null;
  isSharedWithOffice: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface CreateTemplateInput {
  name: string;
  entityType: string;
  level: ImportLevel;
  parentMapping?: Record<string, string>;
  childMapping?: Record<string, string>;
  isSharedWithOffice: boolean;
}

export interface UpdateTemplateInput {
  name?: string;
  parentMapping?: Record<string, string>;
  childMapping?: Record<string, string>;
  isSharedWithOffice?: boolean;
}

export interface ListTablesResult {
  entities: ImportEntityDef[];
  parentChildPairs: ImportParentChildDef[];
}

export interface ListHistoryResult {
  batches: ImportBatchSummary[];
  nextCursor: string | null;
}

export interface HistoryFilters {
  entityType?: string;
  status?: string;
  level?: ImportLevel;
  dateFrom?: string;
  dateTo?: string;
  cursor?: string;
  limit?: number;
}

export interface AiUsageBucket {
  feature: string;
  model: string;
  status: string;
  calls: number;
  inputTokens: number;
  outputTokens: number;
}

export interface AiUsageResult {
  days: number;
  totalCalls: number;
  totalInputTokens: number;
  totalOutputTokens: number;
  byFeature: AiUsageBucket[];
}

export interface TablesMeta {
  defaultEncoding: FileEncoding;
  defaultFormat: FileFormat;
  aiSettings: DataImportAiSettings;
}

export async function listTables(): Promise<ListTablesResult> {
  return call('/api/admin/import/tables');
}

export async function listBatches(filters: HistoryFilters = {}): Promise<ListHistoryResult> {
  const p = new URLSearchParams();
  if (filters.entityType) p.set('entityType', filters.entityType);
  if (filters.status) p.set('status', filters.status);
  if (filters.level) p.set('level', filters.level);
  if (filters.dateFrom) p.set('dateFrom', filters.dateFrom);
  if (filters.dateTo) p.set('dateTo', filters.dateTo);
  if (filters.cursor) p.set('cursor', filters.cursor);
  if (filters.limit) p.set('limit', String(filters.limit));
  const qs = p.toString();
  return call(`/api/admin/import/history${qs ? `?${qs}` : ''}`);
}

export async function getBatch(
  batchId: string,
  opts: { include?: 'rows'; cursor?: string; limit?: number; level?: 'PARENT' | 'CHILD'; status?: string } = {},
): Promise<{ batch: ImportBatchDetail; rows: DataImportRowResult[] | null; total: number | null; nextCursor: string | null }> {
  const p = new URLSearchParams();
  if (opts.include) p.set('include', opts.include);
  if (opts.cursor) p.set('cursor', opts.cursor);
  if (opts.limit) p.set('limit', String(opts.limit));
  if (opts.level) p.set('level', opts.level);
  if (opts.status) p.set('status', opts.status);
  const qs = p.toString();
  return call(`/api/admin/import/history/${encodeURIComponent(batchId)}${qs ? `?${qs}` : ''}`);
}

export async function getBatchDiff(
  batchId: string,
  opts: { cursor?: string; limit?: number; recompute?: boolean } = {},
): Promise<{
  diffs: Array<{ rowId: string; rowIndex: number; entityId: string | null; diff: Record<string, { from: unknown; to: unknown }> }>;
  nextCursor: string | null;
}> {
  const p = new URLSearchParams();
  if (opts.cursor) p.set('cursor', opts.cursor);
  if (opts.limit) p.set('limit', String(opts.limit));
  if (opts.recompute) p.set('recompute', 'true');
  const qs = p.toString();
  return call(`/api/admin/import/${encodeURIComponent(batchId)}/diff${qs ? `?${qs}` : ''}`);
}

export async function uploadBatch(input: UploadBatchInput): Promise<UploadBatchResult> {
  const form = new FormData();
  form.append('file', input.file);
  form.append('entityType', input.entityType);
  if (input.level) form.append('level', input.level);
  if (input.parentEntityType) form.append('parentEntityType', input.parentEntityType);
  if (input.childEntityType) form.append('childEntityType', input.childEntityType);
  if (input.fileKeyParent) form.append('fileKeyParent', input.fileKeyParent);
  if (input.fileKeyChild) form.append('fileKeyChild', input.fileKeyChild);
  if (input.encoding) form.append('encoding', input.encoding);
  if (input.officeId) form.append('officeId', input.officeId);

  const csrf = getCsrfToken();
  const headers: Record<string, string> = {};
  if (csrf) headers['x-csrf-token'] = csrf;
  const res = await fetch('/api/admin/import', {
    method: 'POST',
    body: form,
    credentials: 'include',
    headers,
  });
  if (!res.ok) {
    const body = (await res.json().catch(() => ({}))) as { error?: { code?: string } };
    throw new ApiError(res.status, body.error?.code ?? 'upload_failed');
  }
  return res.json();
}

export async function validateBatch(batchId: string): Promise<ValidateBatchResult> {
  return call(`/api/admin/import/${encodeURIComponent(batchId)}/validate`, { method: 'POST' }, true);
}

export async function confirmBatch(batchId: string, input: ConfirmBatchInput): Promise<ConfirmBatchResult> {
  return call(
    `/api/admin/import/${encodeURIComponent(batchId)}/confirm`,
    { method: 'POST', body: JSON.stringify(input) },
    true,
  );
}

export async function rollbackBatch(batchId: string): Promise<RollbackBatchResult> {
  return call(`/api/admin/import/${encodeURIComponent(batchId)}/rollback`, { method: 'POST' }, true);
}

export async function getQualityReport(batchId: string): Promise<DataImportQualityReport> {
  return call(`/api/admin/import/${encodeURIComponent(batchId)}/quality`, { method: 'POST' }, true);
}

export async function explainErrors(batchId: string): Promise<DataImportErrorExplanation> {
  return call(`/api/admin/import/${encodeURIComponent(batchId)}/explain-errors`, { method: 'POST' }, true);
}

export async function listTemplates(entityType?: string): Promise<{ templates: ImportTemplate[] }> {
  const qs = entityType ? `?entityType=${encodeURIComponent(entityType)}` : '';
  return call(`/api/admin/import/templates${qs}`);
}

export async function createTemplate(input: CreateTemplateInput): Promise<ImportTemplate> {
  return call('/api/admin/import/templates', { method: 'POST', body: JSON.stringify(input) }, true);
}

export async function updateTemplate(id: string, input: UpdateTemplateInput): Promise<ImportTemplate> {
  return call(`/api/admin/import/templates/${encodeURIComponent(id)}`, { method: 'PATCH', body: JSON.stringify(input) }, true);
}

export async function deleteTemplate(id: string): Promise<{ id: string; deleted: boolean }> {
  return call(`/api/admin/import/templates/${encodeURIComponent(id)}`, { method: 'DELETE' }, true);
}

export async function getAiUsage(days = 30, officeId?: string): Promise<AiUsageResult> {
  const p = new URLSearchParams({ days: String(days) });
  if (officeId) p.set('officeId', officeId);
  return call(`/api/admin/import/ai-usage?${p.toString()}`);
}

export function sampleCsvUrl(entityType: string): string {
  return `/api/admin/import/sample/${encodeURIComponent(entityType)}`;
}

export function sampleMultiCsvUrl(parentType: string, childType: string): string {
  return `/api/admin/import/sample/${encodeURIComponent(parentType)}?childEntityType=${encodeURIComponent(childType)}`;
}
