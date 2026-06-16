import { ApiError } from './auth';
import { createListFetcher } from './create-list-fetcher';

async function call<T>(path: string): Promise<T> {
  const res = await fetch(path, { credentials: 'include' });
  const text = await res.text();
  let body: unknown = null;
  if (text) { try { body = JSON.parse(text); } catch { body = text; } }
  if (!res.ok) {
    const err = (body as { error?: { code?: string } } | null)?.error;
    throw new ApiError(res.status, err?.code ?? 'http_error');
  }
  return body as T;
}

export type LogActor = { id: string; name: string; email: string | null };

export type SystemLogRow = {
  id: string; createdAt: string; userId: string | null; ipAddress: string | null;
  method: string | null; endpoint: string | null; statusCode: number | null;
  responseTime: number | null; actionType: string | null; errorMessage: string | null;
  actor: LogActor | null;
};

export type AuditLogRow = {
  id: string; createdAt: string; adminUserId: string; logType: string;
  searchCriteria: unknown; resultCount: number; ipAddress: string;
  actor: LogActor | null;
};

export type AppLogRow = {
  id: string; createdAt: string; userId: string | null; ipAddress: string | null;
  module: string; actionType: string; metadata: unknown; level: string | null;
  actor: LogActor | null;
};

export type AuthLogRow = {
  id: string; createdAt: string; userId: string | null; ip: string | null;
  authType: string | null; platform: string | null; location: string | null;
  status: string | null; actionType: string | null; hostInfo: string | null;
  jti: string | null; sessionEnd: string | null; sessionDuration: number | null;
  actor: LogActor | null;
};

export type DmsLogRow = {
  id: string; createdAt: string; userId: string | null; ipAddress: string | null;
  documentId: string; actionType: string; model: string; modelId: string;
  fileName: string | null; success: boolean; actor: LogActor | null;
};

export type AiUsageLogRow = {
  id: string; createdAt: string; userId: string | null; officeId: string | null;
  feature: string; surface: string; model: string; inputTokens: number;
  outputTokens: number; durationMs: number; status: string; actor: LogActor | null;
};

export type CommsLogRow = {
  id: string; createdAt: string; contactId: string; userId: string | null;
  actionType: string; direction: string; subject: string | null; body: string | null;
  actor: LogActor | null;
};

export type LibraryLogRow = {
  id: string; createdAt: string; libraryId: string; userId: string | null;
  ipAddress: string | null; actionType: string; metadata: unknown;
  actor: LogActor | null;
};

export type AnonymizerLogRow = {
  id: string; createdAt: string; completedAt: string | null; entityType: string;
  entityId: string; requestedBy: string; fieldsRedacted: string[]; status: string;
  error: string | null; jobId: string | null; actor: LogActor | null;
};

export type RetentionLogRow = {
  id: string; ranAt: string; policyId: string; policy?: { label: string | null } | null;
  deletedCount: number; thresholdAt: string;
};

function buildQuery(params: Record<string, string | number | undefined>): URLSearchParams {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== '') q.set(k, String(v));
  }
  return q;
}

export async function listSystemLogs(params?: {
  cursor?: string; limit?: number; userId?: string; endpoint?: string;
  statusCode?: number; actionType?: string; from?: string; to?: string;
}): Promise<{ rows: SystemLogRow[]; nextCursor: string | null; total?: number }> {
  return call(`/api/admin/logs/system?${buildQuery(params ?? {})}`);
}

export interface AuditLogListOpts {
  cursor?: string;
  limit?: number;
  userId?: string;
  logType?: string;
  from?: string;
  to?: string;
  /** Sort as `field:dir` (toolkit). */
  sort?: string;
  /** Advanced FilterBuilder groups, base64(JSON) — translated server-side. */
  filter?: string;
}

/**
 * List audit access logs via the shared list-fetcher (toolkit). Normalizes the
 * envelope to `{ rows, nextCursor?, total }`. Audit logs are read-only and have
 * no offline snapshot, so there is no offline fallback.
 */
export const listAuditLogs = createListFetcher<AuditLogRow, AuditLogListOpts>({
  endpoint: '/api/admin/logs/audit',
  listKey: 'rows',
});

export async function listAppLogs(params?: {
  cursor?: string; limit?: number; userId?: string; module?: string;
  level?: string; from?: string; to?: string;
}): Promise<{ rows: AppLogRow[]; nextCursor: string | null; total?: number }> {
  return call(`/api/admin/logs/app?${buildQuery(params ?? {})}`);
}

export async function listAuthLogs(params?: {
  cursor?: string; limit?: number; userId?: string; actionType?: string;
  status?: string; from?: string; to?: string;
}): Promise<{ rows: AuthLogRow[]; nextCursor: string | null; total?: number }> {
  return call(`/api/admin/logs/auth?${buildQuery(params ?? {})}`);
}

export async function listDmsLogs(params?: {
  cursor?: string; limit?: number; userId?: string; actionType?: string;
  model?: string; from?: string; to?: string;
}): Promise<{ rows: DmsLogRow[]; nextCursor: string | null; total?: number }> {
  return call(`/api/admin/logs/dms?${buildQuery(params ?? {})}`);
}

export async function listAiUsageLogs(params?: {
  cursor?: string; limit?: number; userId?: string; feature?: string;
  surface?: string; status?: string; from?: string; to?: string;
}): Promise<{ rows: AiUsageLogRow[]; nextCursor: string | null; total?: number }> {
  return call(`/api/admin/logs/ai-usage?${buildQuery(params ?? {})}`);
}

export async function listCommsLogs(params?: {
  cursor?: string; limit?: number; userId?: string; actionType?: string;
  direction?: string; from?: string; to?: string;
}): Promise<{ rows: CommsLogRow[]; nextCursor: string | null; total?: number }> {
  return call(`/api/admin/logs/comms?${buildQuery(params ?? {})}`);
}

export async function listLibraryLogs(params?: {
  cursor?: string; limit?: number; userId?: string; actionType?: string;
  from?: string; to?: string;
}): Promise<{ rows: LibraryLogRow[]; nextCursor: string | null; total?: number }> {
  return call(`/api/admin/logs/library?${buildQuery(params ?? {})}`);
}

export async function listAnonymizerLogs(params?: {
  cursor?: string; limit?: number; status?: string; entityType?: string;
  from?: string; to?: string;
}): Promise<{ rows: AnonymizerLogRow[]; nextCursor: string | null; total?: number }> {
  return call(`/api/admin/logs/anonymizer?${buildQuery(params ?? {})}`);
}

export async function listRetentionLogs(params?: {
  cursor?: string; limit?: number; policyId?: string; from?: string; to?: string;
}): Promise<{ rows: RetentionLogRow[]; nextCursor: string | null; total?: number }> {
  return call(`/api/admin/logs/retention?${buildQuery(params ?? {})}`);
}
