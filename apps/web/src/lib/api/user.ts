import { ApiError } from './auth';

function readCookie(name: string): string | null {
  if (typeof document === 'undefined') return null;
  for (const part of document.cookie.split(';')) {
    const [k, ...rest] = part.trim().split('=');
    if (k === name) return decodeURIComponent(rest.join('='));
  }
  return null;
}

async function authedCall<T>(path: string, init: RequestInit = {}): Promise<T> {
  const csrf = readCookie('ga10_csrf');
  const res = await fetch(path, {
    ...init,
    credentials: 'include',
    headers: {
      'content-type': 'application/json',
      ...(csrf ? { 'x-csrf-token': csrf } : {}),
      ...(init.headers ?? {}),
    },
  });
  const text = await res.text();
  let body: unknown = null;
  if (text) {
    try { body = JSON.parse(text); } catch { body = text; }
  }
  if (!res.ok) {
    const err = (body as { error?: { code?: string; details?: unknown } } | null)?.error;
    throw new ApiError(res.status, err?.code ?? 'http_error', err?.details);
  }
  return body as T;
}

export interface UserProfile {
  id: string;
  email: string | null;
  emailVerified: boolean;
  firstName: string | null;
  lastName: string | null;
  username: string | null;
  address: string | null;
  phone: string | null;
  /** Calendar string `YYYY-MM-DD` or null. */
  birthDate: string | null;
  profileImage: string | null;
}

export async function getProfile(): Promise<UserProfile> {
  return authedCall('/api/user/profile', { method: 'GET' });
}

export async function updateProfile(data: {
  firstName?: string;
  lastName?: string;
  address?: string | null;
  phone?: string | null;
  birthDate?: string | null;
}): Promise<{ ok: boolean }> {
  return authedCall('/api/user/profile', {
    method: 'PATCH',
    body: JSON.stringify(data),
  });
}

export async function changePassword(input: {
  currentPassword: string;
  newPassword: string;
}): Promise<{ ok: boolean }> {
  return authedCall('/api/auth/change-password', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export async function setPreference(
  type: 'theme' | 'language' | 'mode',
  value: string,
): Promise<{ ok: boolean }> {
  return authedCall('/api/user/preference', {
    method: 'POST',
    body: JSON.stringify({ type, value }),
  });
}

export async function completeWelcome(): Promise<{ ok: boolean }> {
  return authedCall('/api/user/welcome/complete', { method: 'POST' });
}

export async function acceptStaffConsent(): Promise<{ ok: boolean }> {
  return authedCall('/api/user/consent/accept', { method: 'POST' });
}

export async function uploadProfilePhoto(file: File): Promise<{ profileImage: string }> {
  const csrf = readCookie('ga10_csrf');
  const formData = new FormData();
  formData.append('file', file);
  const res = await fetch('/api/user/profile/photo', {
    method: 'POST',
    credentials: 'include',
    headers: { ...(csrf ? { 'x-csrf-token': csrf } : {}) },
    body: formData,
  });
  const text = await res.text();
  let body: unknown = null;
  if (text) {
    try { body = JSON.parse(text); } catch { body = text; }
  }
  if (!res.ok) {
    const err = (body as { error?: { code?: string } } | null)?.error;
    throw new ApiError(res.status, err?.code ?? 'upload_failed');
  }
  return body as { profileImage: string };
}

export async function deleteProfilePhoto(): Promise<{ ok: boolean }> {
  return authedCall('/api/user/profile/photo', { method: 'DELETE' });
}
