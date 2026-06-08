import { ApiError } from './auth';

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

export interface NotificationItem {
  id: string;
  userId: string;
  title: string;
  body: string;
  type: number;
  link: string | null;
  read: boolean;
  createdAt: string;
  readAt: string | null;
}

export interface NotificationList {
  items: NotificationItem[];
  total: number;
  unreadCount: number;
}

export async function listNotifications(opts: { unread?: boolean; limit?: number; cursor?: string } = {}): Promise<NotificationList> {
  const params = new URLSearchParams();
  if (opts.unread) params.set('unread', '1');
  if (opts.limit !== undefined) params.set('limit', String(opts.limit));
  if (opts.cursor) params.set('cursor', opts.cursor);
  const qs = params.toString();
  return call(`/api/notifications${qs ? `?${qs}` : ''}`);
}

export async function markRead(id: string): Promise<{ id: string }> {
  return call(`/api/notifications/${encodeURIComponent(id)}/read`, { method: 'POST', body: '{}' }, { csrf: true });
}

export async function markAllRead(): Promise<{ updated: number }> {
  return call('/api/notifications/read-all', { method: 'POST', body: '{}' }, { csrf: true });
}
