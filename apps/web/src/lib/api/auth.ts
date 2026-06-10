// Client-side wrappers for /api/auth/*. Mutations on authenticated
// endpoints echo the ga10_csrf cookie back in X-CSRF-Token.

import { call, getCsrfToken } from './client';

export { ApiError } from './client';

export interface AuthUser {
  id: string;
  email: string;
  username: string | null;
  firstName: string | null;
  lastName: string | null;
  profileImage: string | null;
  roles: string[];
  officeIds: string[];
  firstLoginCompletedAt: string | null;
  staffConsentAcceptedAt: string | null;
  // True only when an active staff agreement exists and this user hasn't
  // accepted it. Drives the blocking consent gate in AppShell.
  staffConsentPending: boolean;
}

export async function login(input: { email: string; password: string }): Promise<{ user: AuthUser }> {
  return call('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export async function me(): Promise<{ user: AuthUser }> {
  return call('/api/auth/me', { method: 'GET' });
}

export async function logout(): Promise<void> {
  // Sync v2 (F4): logout now returns 204 No Content (empty body).
  const csrf = getCsrfToken();
  await call<null>('/api/auth/logout', {
    method: 'POST',
    headers: csrf ? { 'x-csrf-token': csrf } : {},
  });
}

export async function signup(input: {
  email: string;
  password: string;
  firstName?: string;
  lastName?: string;
}): Promise<{ user: AuthUser }> {
  return call('/api/auth/signup', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export async function forgotPassword(email: string): Promise<{ ok: boolean }> {
  return call('/api/auth/forgot-password', {
    method: 'POST',
    body: JSON.stringify({ email }),
  });
}

export async function resetPassword(input: {
  token: string;
  password: string;
}): Promise<{ user: AuthUser }> {
  return call('/api/auth/reset-password', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}
