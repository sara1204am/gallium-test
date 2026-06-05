// Cookie names + helpers. Names stay `zn45_*` for the duration of coexistence
// with the legacy Angular/Fastify stack (migrate at Tier 3 cutover via
// /api/auth/exchange-cookie + cookie rename).
import type { ResponseCookie } from 'next/dist/compiled/@edge-runtime/cookies';
import { randomBytes } from 'node:crypto';
import { env } from '../env';

export const COOKIE_NAMES = {
  access: 'zn45_token',
  refresh: 'zn45_refresh',
  csrf: 'zn45_csrf',
} as const;

const baseAttrs = {
  domain: env.COOKIE_DOMAIN === 'localhost' ? undefined : env.COOKIE_DOMAIN,
  secure: env.COOKIE_SECURE,
  sameSite: 'lax' as const,
};

// httpOnly cookies — JS in the browser must never read these.
export function accessCookie(token: string): ResponseCookie {
  return {
    name: COOKIE_NAMES.access,
    value: token,
    httpOnly: true,
    path: '/',
    ...baseAttrs,
  };
}

export function refreshCookie(token: string): ResponseCookie {
  return {
    name: COOKIE_NAMES.refresh,
    value: token,
    httpOnly: true,
    path: '/api/auth',
    ...baseAttrs,
  };
}

// Sync v2 (F4): the opaque DB-backed refresh token. Same httpOnly + SameSite=Lax
// attributes as the legacy refresh cookie, but carries an explicit `maxAge`
// derived from the token's own `expiresAt` (30 d) so the browser drops it in
// lock-step with the server-side row.
export function opaqueRefreshCookie(token: string, expiresAt: Date): ResponseCookie {
  const maxAge = Math.max(0, Math.floor((expiresAt.getTime() - Date.now()) / 1000));
  return {
    name: COOKIE_NAMES.refresh,
    value: token,
    httpOnly: true,
    path: '/api/auth',
    maxAge,
    ...baseAttrs,
  };
}

// CSRF cookie is NOT httpOnly — the client reads it and echoes it in
// `X-CSRF-Token`. Double-submit pattern per security.md + auth-acl.md.
export function csrfCookie(token: string): ResponseCookie {
  return {
    name: COOKIE_NAMES.csrf,
    value: token,
    httpOnly: false,
    path: '/',
    ...baseAttrs,
  };
}

export function clearCookie(name: string, path: string): ResponseCookie {
  return {
    name,
    value: '',
    httpOnly: name !== COOKIE_NAMES.csrf,
    path,
    expires: new Date(0),
    ...baseAttrs,
  };
}

export function generateCsrfToken(): string {
  return randomBytes(32).toString('hex');
}
