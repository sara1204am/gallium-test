'use client';

import { call, ApiError, getCsrfToken } from './client';

function csrfHeaders(extra: Record<string, string> = {}): Record<string, string> {
  const c = getCsrfToken();
  return c ? { ...extra, 'x-csrf-token': c } : extra;
}

export interface AdminThemes {
  defaultId: string;
  mode: 'light' | 'dark';
  customColors: Record<string, string>;
}
export interface AdminLanguage { locale: string; }
export interface AdminBranding {
  logoH: string | null;
  logoV: string | null;
  favicon: string | null;
  faviconSizes: Record<string, string> | null;
  preset: string | null;
  platformName: string;
}
export interface AdminLogin {
  layout: 'split-left' | 'split-right' | 'fullbg-modal' | 'solid-color-modal';
  solidColor: string;
  overlayText: string;
  imageUrls: string[];
  showPasskey: boolean;
  showForgot: boolean;
  showRemember: boolean;
  showBeneficiary: boolean;
}
export interface AdminPortal {
  layout: 'split-card' | 'centered-card';
  gradientFrom: string;
  gradientTo: string;
  imageKeys: string[];
  imageUrls: string[];
  overlayText: string;
  showSignup: boolean;
}
/** The runtime settings (waves A/B-cache) resolved to value-or-default. */
export interface AdminRuntime {
  upload_max_bytes_branding: number;
  upload_max_bytes_dms: number;
  upload_max_avatar_size: number;
  search_min_chars: number;
  search_default_limit: number;
  search_max_limit: number;
  page_size_default: number;
  page_size_max: number;
  export_row_cap: number;
  ux_font_family: string;
  ux_enable_transitions: boolean;
  ux_disable_external_avatars: boolean;
  cache_ttl_catalog: number;
  cache_ttl_beneficiary: number;
  cache_catalog_client_max_age_ms: number;
  cache_search_ttl: number;
  loc_date_format: string;
  loc_time_format: string;
  loc_timezone: string;
}

export interface AdminAllSettings {
  themes: AdminThemes;
  language: AdminLanguage;
  branding: AdminBranding;
  login: AdminLogin;
  portal: AdminPortal;
  runtime: AdminRuntime;
}

export async function fetchAllSettings(): Promise<AdminAllSettings> {
  return call<AdminAllSettings>('/api/admin/system-settings', { method: 'GET' });
}

export async function putSection<T>(
  section:
    | 'themes'
    | 'language'
    | 'branding'
    | 'login'
    | 'portal'
    | 'uploads'
    | 'search'
    | 'ux'
    | 'performance'
    | 'localization',
  body: unknown,
): Promise<T> {
  return call<T>(`/api/admin/system-settings/${section}`, {
    method: 'PUT',
    body: JSON.stringify(body),
    headers: csrfHeaders({ 'content-type': 'application/json' }),
  });
}

export async function uploadAsset(field: string, file: File): Promise<{ key: string }> {
  const form = new FormData();
  form.append('field', field);
  form.append('file', file);
  // Use raw fetch here — `call()` always injects content-type: application/json
  // which breaks multipart/form-data (browser must set the boundary itself).
  const res = await fetch('/api/admin/system-settings/upload', {
    method: 'POST',
    credentials: 'include',
    headers: csrfHeaders(),
    body: form,
  });
  if (!res.ok) {
    const body = await res.json().catch(() => null) as { error?: { code?: string } } | null;
    throw new ApiError(res.status, body?.error?.code ?? 'upload_failed');
  }
  return res.json() as Promise<{ key: string }>;
}

export async function deleteAsset(key: string): Promise<void> {
  await call(`/api/admin/system-settings/upload?key=${encodeURIComponent(key)}`, {
    method: 'DELETE',
    headers: csrfHeaders(),
  });
}

export { ApiError };
