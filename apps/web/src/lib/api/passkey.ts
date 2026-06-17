// Client wrappers for /api/auth/passkey/* — pair with @simplewebauthn/browser
// which actually drives the WebAuthn UI in the browser.
import {
  startAuthentication,
  startRegistration,
} from '@simplewebauthn/browser';
import type {
  AuthenticationResponseJSON,
  PublicKeyCredentialCreationOptionsJSON,
  PublicKeyCredentialRequestOptionsJSON,
  RegistrationResponseJSON,
} from '@simplewebauthn/types';
import { ApiError, type AuthUser } from './auth';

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
    const csrf = readCookie('ga10_csrf');
    if (csrf) headers['x-csrf-token'] = csrf;
  }
  const res = await fetch(path, { ...init, credentials: 'include', headers });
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

// ─── Listing ─────────────────────────────────────────────────────────────────

export interface PasskeyListItem {
  id: string;
  idPreview: string;
  nickname: string | null;
  deviceType: string | null;
  backedUp: boolean | null;
  createdAt: string;
  lastUsedAt: string | null;
  transports: string[] | null;
}

export async function listPasskeys(): Promise<PasskeyListItem[]> {
  const r = await call<{ passkeys: PasskeyListItem[] }>('/api/auth/passkey/list', { method: 'GET' });
  return r.passkeys;
}

export interface PasskeyOverview {
  passkeys: PasskeyListItem[];
  /** Whether the user has any recovery codes (used for the last-method warning). */
  hasRecoveryCodes: boolean;
}

export async function getPasskeys(): Promise<PasskeyOverview> {
  return call<PasskeyOverview>('/api/auth/passkey/list', { method: 'GET' });
}

/** Remove a single passkey; re-authenticates with the current password. */
export async function deletePasskey(id: string, currentPassword: string): Promise<{ ok: boolean }> {
  return call(
    `/api/auth/passkey/${encodeURIComponent(id)}`,
    { method: 'DELETE', body: JSON.stringify({ currentPassword }) },
    { csrf: true },
  );
}

// ─── Enrollment (browser-driven) ─────────────────────────────────────────────

export async function enrollPasskey(nickname?: string): Promise<{ credentialId: string }> {
  // 1. Get options from the server.
  const startRes = await call<{ options: PublicKeyCredentialCreationOptionsJSON }>(
    '/api/auth/passkey/register/start',
    { method: 'POST' },
    { csrf: true },
  );
  // 2. Drive the WebAuthn UI in the browser. Throws on cancel.
  const response: RegistrationResponseJSON = await startRegistration({
    optionsJSON: startRes.options,
  });
  // 3. Send the credential to the server for verification + persistence.
  return call('/api/auth/passkey/register/finish', {
    method: 'POST',
    body: JSON.stringify({ response, ...(nickname ? { nickname } : {}) }),
  }, { csrf: true });
}

// ─── Authentication (anonymous, used from /login) ────────────────────────────

export async function loginWithPasskey(email: string): Promise<{ user: AuthUser }> {
  const startRes = await call<{ options: PublicKeyCredentialRequestOptionsJSON }>(
    '/api/auth/passkey/authenticate/start',
    { method: 'POST', body: JSON.stringify({ email }) },
  );
  const response: AuthenticationResponseJSON = await startAuthentication({
    optionsJSON: startRes.options,
  });
  return call('/api/auth/passkey/authenticate/finish', {
    method: 'POST',
    body: JSON.stringify({ email, response }),
  });
}

// ─── Recovery codes ──────────────────────────────────────────────────────────

export async function generateRecoveryCodes(): Promise<{ codes: string[]; generatedAt: string }> {
  return call('/api/auth/passkey/recovery-codes/generate', { method: 'POST' }, { csrf: true });
}
