// @vitest-environment jsdom
/**
 * `recovery` — anonymous passkey-recovery wrappers. No csrf, no session. Local
 * `call()` throws ApiError on non-OK. We assert verb+url(+body) and the error path.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  requestRecoveryLink,
  verifyRecoveryToken,
  completeRecovery,
  redeemRecoveryCode,
} from './recovery';
import { ApiError } from './auth';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status });
}

let fetchMock: ReturnType<typeof vi.fn>;
const lastUrl = () => String(fetchMock.mock.calls.at(-1)?.[0]);
const lastInit = () => fetchMock.mock.calls.at(-1)?.[1] as RequestInit;

beforeEach(() => {
  fetchMock = vi.fn(() => Promise.resolve(jsonResponse({ ok: true })));
  vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => vi.unstubAllGlobals());

describe('flows', () => {
  it('requestRecoveryLink POSTs the email', async () => {
    await requestRecoveryLink('a@b.c');
    expect([lastUrl(), lastInit().method]).toEqual(['/api/auth/passkey/recovery/request-link', 'POST']);
    expect(JSON.parse(lastInit().body as string)).toEqual({ email: 'a@b.c' });
  });

  it('verifyRecoveryToken GETs the encoded token', async () => {
    await verifyRecoveryToken('tok 1');
    expect([lastUrl(), lastInit().method]).toEqual(['/api/auth/passkey/recovery/verify/tok%201', 'GET']);
  });

  it('completeRecovery POSTs token+password', async () => {
    await completeRecovery({ token: 't', password: 'p' });
    expect([lastUrl(), lastInit().method]).toEqual(['/api/auth/passkey/recovery/complete', 'POST']);
    expect(JSON.parse(lastInit().body as string)).toEqual({ token: 't', password: 'p' });
  });

  it('redeemRecoveryCode POSTs email+code+password', async () => {
    await redeemRecoveryCode({ email: 'a@b.c', code: 'X', password: 'p' });
    expect([lastUrl(), lastInit().method]).toEqual(['/api/auth/passkey/recovery/use', 'POST']);
    expect(JSON.parse(lastInit().body as string)).toMatchObject({ code: 'X' });
  });
});

describe('error path', () => {
  it('throws ApiError on non-OK', async () => {
    fetchMock.mockImplementation(() => Promise.resolve(jsonResponse({ error: { code: 'rate_limited' } }, 429)));
    await expect(requestRecoveryLink('a@b.c')).rejects.toBeInstanceOf(ApiError);
    await expect(requestRecoveryLink('a@b.c')).rejects.toMatchObject({ status: 429, code: 'rate_limited' });
  });
});
