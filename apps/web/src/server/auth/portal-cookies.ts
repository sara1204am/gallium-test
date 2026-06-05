// Portal cookie set — separate names from staff cookies so the browser
// scopes them independently. Staff and portal sessions can coexist in the
// same browser (e.g. an admin testing the portal flow); the cross-token
// guard at middleware ensures neither cookie reaches the other namespace.
import type { ResponseCookie } from 'next/dist/compiled/@edge-runtime/cookies';
import { env } from '../env';

export const PORTAL_COOKIE_NAMES = {
  access: 'ga10_portal_token',
  csrf: 'ga10_portal_csrf',
} as const;

const baseAttrs = {
  domain: env.COOKIE_DOMAIN === 'localhost' ? undefined : env.COOKIE_DOMAIN,
  secure: env.COOKIE_SECURE,
  sameSite: 'lax' as const,
};

export function portalAccessCookie(token: string): ResponseCookie {
  return {
    name: PORTAL_COOKIE_NAMES.access,
    value: token,
    httpOnly: true,
    path: '/',
    ...baseAttrs,
  };
}

// Not httpOnly — client reads it and echoes in `X-CSRF-Token` (double-submit).
export function portalCsrfCookie(token: string): ResponseCookie {
  return {
    name: PORTAL_COOKIE_NAMES.csrf,
    value: token,
    httpOnly: false,
    path: '/',
    ...baseAttrs,
  };
}

export function clearPortalCookies(): ResponseCookie[] {
  return [
    {
      name: PORTAL_COOKIE_NAMES.access,
      value: '',
      httpOnly: true,
      path: '/',
      expires: new Date(0),
      ...baseAttrs,
    },
    {
      name: PORTAL_COOKIE_NAMES.csrf,
      value: '',
      httpOnly: false,
      path: '/',
      expires: new Date(0),
      ...baseAttrs,
    },
  ];
}
