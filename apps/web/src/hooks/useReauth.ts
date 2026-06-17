'use client';

// Client for the step-up re-authentication endpoints (/api/auth/reauth/*).
// Consumed by ConfirmActionDialog's ReauthStep. Mirrors the fetch/CSRF shape of
// lib/api/passkey.ts (same `call` + cookie reader) and drives the WebAuthn UI
// via @simplewebauthn/browser. Never imports from src/server.
import { useMemo } from 'react';
import { startAuthentication } from '@simplewebauthn/browser';
import type {
  AuthenticationResponseJSON,
  PublicKeyCredentialRequestOptionsJSON,
} from '@simplewebauthn/types';

/** Step-up methods available to the current user (totp is the future seam). */
export interface ReauthMethods {
  password: boolean;
  passkey: boolean;
  totp: boolean;
}

export class ReauthError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
  ) {
    super(code);
    this.name = 'ReauthError';
  }
}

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
    const err = (body as { error?: { code?: string } } | null)?.error;
    throw new ReauthError(res.status, err?.code ?? 'http_error');
  }
  return body as T;
}

export interface ReauthApi {
  getMethods: () => Promise<ReauthMethods>;
  verifyPassword: (password: string) => Promise<void>;
  verifyPasskey: () => Promise<void>;
}

export function useReauth(): ReauthApi {
  return useMemo<ReauthApi>(
    () => ({
      getMethods: () => call<ReauthMethods>('/api/auth/reauth/methods', { method: 'GET' }),
      verifyPassword: async (password) => {
        await call('/api/auth/reauth', {
          method: 'POST',
          body: JSON.stringify({ method: 'password', password }),
        }, { csrf: true });
      },
      verifyPasskey: async () => {
        const startRes = await call<{ options: PublicKeyCredentialRequestOptionsJSON }>(
          '/api/auth/reauth/passkey/start',
          { method: 'POST' },
          { csrf: true },
        );
        const response: AuthenticationResponseJSON = await startAuthentication({
          optionsJSON: startRes.options,
        });
        await call('/api/auth/reauth', {
          method: 'POST',
          body: JSON.stringify({ method: 'passkey', response }),
        }, { csrf: true });
      },
    }),
    [],
  );
}
