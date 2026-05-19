import { ApiError } from './auth';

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
    const c = readCookie('zn45_csrf');
    if (c) headers['x-csrf-token'] = c;
  }
  const res = await fetch(path, { ...init, credentials: 'include', headers });
  const text = await res.text();
  let body: unknown = null;
  if (text) { try { body = JSON.parse(text); } catch { body = text; } }
  if (!res.ok) {
    const err = (body as { error?: { code?: string } } | null)?.error;
    throw new ApiError(res.status, err?.code ?? 'http_error');
  }
  return body as T;
}

// ─── Types ────────────────────────────────────────────────────────────────────

export type AlertRecipientType = 'user' | 'role' | 'office' | 'all';

export type AlertRecipientInput =
  | { type: 'all' }
  | { type: 'user';   id: string }
  | { type: 'role';   id: string }
  | { type: 'office'; id: string };

export type AlertRecipientRow = {
  recipientType: AlertRecipientType;
  recipientId:   string | null;
};

export type AlertUser = { userId: string; readAt: string | null };

export type AlertRow = {
  id:          string;
  createdAt:   string;
  userId:      string;
  title:       string;
  content:     string;
  priority:    number;
  type:        number;
  scheduledAt: string | null;
  sent:        boolean;
  createdBy:   { id: string; firstName: string | null; lastName: string | null; email: string | null };
  alertUsers:  AlertUser[];
  recipients:  AlertRecipientRow[];
};

export type AlertCreateInput = {
  title:       string;
  content:     string;
  priority:    number;
  type:        number;
  scheduledAt?: string;
  recipients:  AlertRecipientInput[];
};

// ─── API client ───────────────────────────────────────────────────────────────

export async function listAlerts(params?: {
  cursor?: string; limit?: number; type?: number; sent?: boolean;
}): Promise<{ rows: AlertRow[]; nextCursor: string | null }> {
  const q = new URLSearchParams();
  if (params?.cursor) q.set('cursor', params.cursor);
  if (params?.limit)  q.set('limit', String(params.limit));
  if (params?.type !== undefined) q.set('type', String(params.type));
  if (params?.sent !== undefined) q.set('sent', String(params.sent));
  return call(`/api/admin/alerts?${q}`);
}

export async function getAlert(id: string): Promise<AlertRow> {
  return call(`/api/admin/alerts/${id}`);
}

export async function createAlert(data: AlertCreateInput): Promise<AlertRow> {
  return call(`/api/admin/alerts`, { method: 'POST', body: JSON.stringify(data) }, true);
}

export async function deleteAlert(id: string): Promise<void> {
  await call(`/api/admin/alerts/${id}`, { method: 'DELETE' }, true);
}

export async function markAlertRead(id: string): Promise<void> {
  await call(`/api/admin/alerts/${id}/read`, { method: 'POST', body: '{}' }, true);
}

export async function sendAlert(id: string): Promise<AlertRow> {
  return call(`/api/admin/alerts/${id}/send`, { method: 'POST', body: '{}' }, true);
}
