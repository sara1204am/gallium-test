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

export type SystemLogRow = {
  id: string; createdAt: string; userId: string | null; ipAddress: string | null;
  method: string | null; endpoint: string | null; statusCode: number | null;
  responseTime: number | null; actionType: string | null; errorMessage: string | null;
};

export type AuditLogRow = {
  id: string; createdAt: string; adminUserId: string; logType: string;
  searchCriteria: unknown; resultCount: number; ipAddress: string;
};

export type AppLogRow = {
  id: string; createdAt: string; userId: string | null; ipAddress: string | null;
  module: string; actionType: string; metadata: unknown; level: string | null;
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
}): Promise<{ rows: SystemLogRow[]; nextCursor: string | null }> {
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
}): Promise<{ rows: AppLogRow[]; nextCursor: string | null }> {
  return call(`/api/admin/logs/app?${buildQuery(params ?? {})}`);
}
