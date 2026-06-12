// REQ-9 + REQ-10: Cloudflare Turnstile verifier. Server-side validates the
// `cf-turnstile-response` token a public-form submit must include.
//
// Configuration:
//   - `TURNSTILE_SECRET_KEY` env: required for verification to fire. If
//     unset, `verifyTurnstile` returns `{ ok: true, skipped: true }` so dev
//     environments without a secret stay usable. Production deployments are
//     expected to set this; the submit handler refuses public forms with a
//     null secret in `NODE_ENV=production`.
//   - `TURNSTILE_SITE_KEY` env: client-side only — referenced from React
//     wrapper components, not from this file.

import { env } from '../../env';

const VERIFY_URL = 'https://challenges.cloudflare.com/turnstile/v0/siteverify';

export interface TurnstileResult {
  ok: boolean;
  skipped?: boolean;
  errorCodes?: string[];
}

export async function verifyTurnstile(token: string | null, remoteIp?: string | null): Promise<TurnstileResult> {
  const secret = env.TURNSTILE_SECRET_KEY;
  if (!secret) {
    // SECURITY (REQUIREMENTS R12e): fail CLOSED in production. A missing secret
    // must NOT silently disable the captcha on a public endpoint — that is a
    // misconfiguration, so the verification fails. In non-production (dev/test)
    // it stays open (skipped) so local environments work without a secret.
    if (process.env.NODE_ENV === 'production') {
      return { ok: false, skipped: false, errorCodes: ['turnstile-misconfigured'] };
    }
    return { ok: true, skipped: true };
  }
  if (!token) return { ok: false, errorCodes: ['missing-input-response'] };

  const body = new URLSearchParams();
  body.set('secret', secret);
  body.set('response', token);
  if (remoteIp) body.set('remoteip', remoteIp);

  try {
    const res = await fetch(VERIFY_URL, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: body.toString(),
    });
    const data = (await res.json()) as { success?: boolean; 'error-codes'?: string[] };
    if (data.success) return { ok: true };
    return { ok: false, errorCodes: data['error-codes'] ?? ['unknown'] };
  } catch (err) {
    return { ok: false, errorCodes: [err instanceof Error ? err.message : 'fetch-failed'] };
  }
}
