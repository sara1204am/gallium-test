// Client wrapper for /api/upload/* (F5).
//
// Used by the upload state machine (`lib/upload/state-machine.ts` via the hook)
// and the offline upload worker (`workers/upload.worker.ts`). Cookies are
// attached automatically; the CSRF token is echoed from the ga10_csrf cookie.
import type { PresignRequest, PresignResponse } from '@ga10/shared';
import { ApiError } from './auth';

function readCookie(name: string): string | null {
  if (typeof document === 'undefined') return null;
  for (const part of document.cookie.split(';')) {
    const [k, ...rest] = part.trim().split('=');
    if (k === name) return decodeURIComponent(rest.join('='));
  }
  return null;
}

/**
 * Ask the server for a presigned upload target. The worker sends this with the
 * `X-Worker-Request: 1` header so the SW treats it as NetworkOnly.
 */
export async function getUploadPresign(
  input: PresignRequest,
  opts: { fromWorker?: boolean } = {},
): Promise<PresignResponse> {
  const headers: Record<string, string> = { 'content-type': 'application/json' };
  const csrf = readCookie('ga10_csrf');
  if (csrf) headers['x-csrf-token'] = csrf;
  if (opts.fromWorker) headers['x-worker-request'] = '1';

  const res = await fetch('/api/upload/presign', {
    method: 'POST',
    credentials: 'include',
    headers,
    body: JSON.stringify(input),
  });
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
  return body as PresignResponse;
}
