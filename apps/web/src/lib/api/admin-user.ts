import { ApiError, redirectOnUnauthorized } from './client';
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
    const apiErr = new ApiError(res.status, err?.code ?? 'http_error', err?.details);
    if (apiErr.status === 401) redirectOnUnauthorized();
    throw apiErr;
  }
  return body as T;
}

export type AdminUserRow = {
  id: string;
  email: string | null;
  username: string | null;
  firstName: string | null;
  lastName: string | null;
  status: string | null;
  emailVerified: boolean | null;
  createdAt: string | null;
  roles: { id: string; name: string }[];
  offices: { id: string; code: string; name: string | null }[];
};

export type RoleRow = { id: string; name: string };

export interface AdminUserListOpts {
  cursor?: string;
  limit?: number;
  sort?: string;
  search?: string;
  status?: string;
  /** Advanced FilterBuilder groups, base64(JSON) — translated server-side. */
  filter?: string;
}

/**
 * List users via the shared list-fetcher. Sort, search, simple filters, and
 * advanced filter groups (`filter`) are all resolved by the backend toolkit.
 * Admin-users is an online-only module (no offline snapshot).
 */
export const listAdminUsers = createListFetcher<AdminUserRow, AdminUserListOpts>({
  endpoint: '/api/admin/users',
  listKey: 'rows',
});

export async function getAdminUser(id: string): Promise<AdminUserRow> {
  return call(`/api/admin/users/${id}`);
}

export async function updateAdminUser(
  id: string,
  data: { firstName?: string; lastName?: string; email?: string; status?: string },
): Promise<AdminUserRow> {
  return call(`/api/admin/users/${id}`, { method: 'PUT', body: JSON.stringify(data) }, { csrf: true });
}

export async function deactivateAdminUser(id: string): Promise<void> {
  await call(`/api/admin/users/${id}`, { method: 'DELETE' }, { csrf: true });
}

export async function sendInvitation(data: {
  email: string;
  roleId?: string;
  officeId?: string;
}): Promise<void> {
  await call(`/api/admin/users/invite`, { method: 'POST', body: JSON.stringify(data) }, { csrf: true });
}

export async function addUserRole(userId: string, roleId: string): Promise<AdminUserRow> {
  return call(`/api/admin/users/${userId}/roles`, { method: 'POST', body: JSON.stringify({ roleId }) }, { csrf: true });
}

export async function removeUserRole(userId: string, roleId: string): Promise<void> {
  await call(`/api/admin/users/${userId}/roles/${roleId}`, { method: 'DELETE' }, { csrf: true });
}

export async function addUserOffice(userId: string, officeId: string): Promise<AdminUserRow> {
  return call(`/api/admin/users/${userId}/offices`, { method: 'POST', body: JSON.stringify({ officeId }) }, { csrf: true });
}

export async function removeUserOffice(userId: string, officeId: string): Promise<void> {
  await call(`/api/admin/users/${userId}/offices/${officeId}`, { method: 'DELETE' }, { csrf: true });
}

export async function listRoles(): Promise<RoleRow[]> {
  return call(`/api/admin/roles`);
}

export async function acceptInvitation(data: {
  token: string;
  firstName: string;
  lastName: string;
  password: string;
}): Promise<AdminUserRow> {
  return call(`/api/auth/accept-invite`, { method: 'POST', body: JSON.stringify(data) });
}
