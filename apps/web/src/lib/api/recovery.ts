// Anonymous recovery client wrappers. None of these requires an existing
// session — they are the path back into the platform when all passkeys are
// lost. Server-side enforces IP rate-limit + 24h cool-down per email; the
// client just surfaces the (constant-shape) responses.
import { ApiError, type AuthUser } from './auth';

async function call<T>(path: string, init: RequestInit = {}): Promise<T> {
  const res = await fetch(path, {
    ...init,
    credentials: 'include',
    headers: {
      'content-type': 'application/json',
      ...(init.headers ?? {}),
    },
  });
  let body: unknown = null;
  const text = await res.text();
  if (text) {
    try { body = JSON.parse(text); } catch { body = text; }
  }
  if (!res.ok) {
    const err = (body as { error?: { code?: string; details?: unknown } } | null)?.error;
    throw new ApiError(res.status, err?.code ?? 'http_error', err?.details);
  }
  return body as T;
}

// Magic-link flow ─────────────────────────────────────────────────────────────

export async function requestRecoveryLink(email: string): Promise<{ ok: true; message: string }> {
  return call('/api/auth/passkey/recovery/request-link', {
    method: 'POST',
    body: JSON.stringify({ email }),
  });
}

export interface VerifyTokenResult {
  email: string;
  firstName: string | null;
}

export async function verifyRecoveryToken(token: string): Promise<VerifyTokenResult> {
  return call(`/api/auth/passkey/recovery/verify/${encodeURIComponent(token)}`, { method: 'GET' });
}

export interface CompleteRecoveryResult {
  user: AuthUser;
  revokedPasskeyCount: number;
}

export async function completeRecovery(input: { token: string; password: string }): Promise<CompleteRecoveryResult> {
  return call('/api/auth/passkey/recovery/complete', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

// Recovery-code flow ─────────────────────────────────────────────────────────

export async function redeemRecoveryCode(input: {
  email: string;
  code: string;
  password: string;
}): Promise<{ user: AuthUser }> {
  return call('/api/auth/passkey/recovery/use', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}
