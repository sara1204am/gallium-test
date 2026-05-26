// Runtime forms — client-side API module (Phase 7a).
//
// Two surfaces live here:
//
//   1. The dedicated runtime `/api/forms/*` route table — list published forms,
//      fetch a single form's schema, browse a form's responses. These read the
//      runtime `form_definition` / `form_response` tables. Restored in Phase 7a.
//
//   2. Re-exported renderer/runtime wrappers over the Form Engine endpoints
//      under `/api/form-engine/*` (`resolveForm`, `getDraft`, `saveDraft`,
//      `submitForm`). The fill page uses the resolver + submit path; the list /
//      responses pages use the `/api/forms/*` surface below.
//
// CLIENT FILE: imports nothing from `src/server/*`. Domain types come from
// `@ga10/shared`; server-only result shapes are mirrored here.

import type { FormField } from '@ga10/shared';
import { ApiError } from './client';

function readCookie(name: string): string | null {
  if (typeof document === 'undefined') return null;
  for (const part of document.cookie.split(';')) {
    const [k, ...rest] = part.trim().split('=');
    if (k === name) return decodeURIComponent(rest.join('='));
  }
  return null;
}

async function call<T>(
  path: string,
  init: RequestInit = {},
  opts: { csrf?: boolean } = {},
): Promise<T> {
  const headers: Record<string, string> = {
    'content-type': 'application/json',
    ...(init.headers as Record<string, string> | undefined),
  };
  if (opts.csrf) {
    const c = readCookie('zn45_csrf');
    if (c) headers['x-csrf-token'] = c;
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
    const err = (body as { error?: { code?: string; details?: unknown } } | null)
      ?.error;
    throw new ApiError(res.status, err?.code ?? 'http_error', err?.details);
  }
  return body as T;
}

// ─── Runtime list / detail / responses (`/api/forms/*`) ──────────────────────

export interface FormSummary {
  id: string;
  slug: string;
  name: string;
  description: string | null;
  version: number;
  status: string;
}

export interface FormDetail extends FormSummary {
  fields: FormField[];
}

export interface ResponseRow {
  id: string;
  userEmail: string | null;
  userName: string | null;
  submittedAt: string;
  status: string;
  values: Record<string, unknown>;
}

/** GET /api/forms — published forms the acting user may fill. */
export async function listForms(): Promise<{ items: FormSummary[] }> {
  return call('/api/forms', { method: 'GET' });
}

/** GET /api/forms/:id — a single form's schema + metadata. */
export async function getForm(id: string): Promise<FormDetail> {
  return call(`/api/forms/${encodeURIComponent(id)}`, { method: 'GET' });
}

/**
 * GET /api/forms/:id/responses — admin-gated response browser
 * (Casbin `report:* read`). Drafts are excluded server-side.
 */
export async function listResponses(
  id: string,
  opts: { limit?: number; offset?: number } = {},
): Promise<{ items: ResponseRow[]; total: number }> {
  const params = new URLSearchParams();
  if (opts.limit !== undefined) params.set('limit', String(opts.limit));
  if (opts.offset !== undefined) params.set('offset', String(opts.offset));
  const qs = params.toString();
  return call(
    `/api/forms/${encodeURIComponent(id)}/responses${qs ? `?${qs}` : ''}`,
    { method: 'GET' },
  );
}

/** Build the PDF/JSON export URL for a response (anchor / window.open). */
export function responsePdfUrl(responseId: string, format: 'pdf' | 'json' = 'pdf'): string {
  return `/api/form-engine/pdf/${encodeURIComponent(responseId)}${format === 'json' ? '?format=json' : ''}`;
}

// ─── Renderer / runtime wrappers (`/api/form-engine/*`) ──────────────────────

export {
  resolveForm,
  getDraft,
  saveDraft,
  submitForm,
} from './form-engine';

export type {
  ResolverPayload,
  ResolvedCatalogOption,
  DraftPayload,
  SubmitResult,
} from './form-engine';
