// @vitest-environment jsdom
/**
 * `passkey` — wrappers for /api/auth/passkey/*. The WebAuthn browser calls
 * (`startRegistration`/`startAuthentication`) are mocked so the enroll/login
 * flows resolve without a real authenticator. We assert verb+url(+body+csrf)
 * for each step and the typed error path.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@simplewebauthn/browser', () => ({
  startRegistration: vi.fn(() => Promise.resolve({ id: 'reg-cred' })),
  startAuthentication: vi.fn(() => Promise.resolve({ id: 'auth-cred' })),
}));

import {
  listPasskeys,
  getPasskeys,
  deletePasskey,
  enrollPasskey,
  loginWithPasskey,
  generateRecoveryCodes,
} from './passkey';
import { ApiError } from './auth';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status });
}

let fetchMock: ReturnType<typeof vi.fn>;
const callAt = (i: number) => ({
  url: String(fetchMock.mock.calls[i]?.[0]),
  init: fetchMock.mock.calls[i]?.[1] as RequestInit,
});
const lastUrl = () => String(fetchMock.mock.calls.at(-1)?.[0]);
const lastInit = () => fetchMock.mock.calls.at(-1)?.[1] as RequestInit;
const headers = () => lastInit().headers as Record<string, string>;

beforeEach(() => {
  fetchMock = vi.fn(() => Promise.resolve(jsonResponse({ ok: true, options: {} })));
  vi.stubGlobal('fetch', fetchMock);
  document.cookie = 'ga10_csrf=pk-csrf';
});
afterEach(() => vi.unstubAllGlobals());

describe('listing', () => {
  it('listPasskeys unwraps the passkeys array', async () => {
    fetchMock.mockImplementation(() => Promise.resolve(jsonResponse({ passkeys: [{ id: 'p1' }] })));
    const r = await listPasskeys();
    expect(lastUrl()).toBe('/api/auth/passkey/list');
    expect(r).toEqual([{ id: 'p1' }]);
  });

  it('getPasskeys returns the full overview', async () => {
    fetchMock.mockImplementation(() => Promise.resolve(jsonResponse({ passkeys: [], hasRecoveryCodes: true })));
    const r = await getPasskeys();
    expect(r.hasRecoveryCodes).toBe(true);
  });
});

describe('mutations', () => {
  it('deletePasskey DELETEs with csrf + re-auth password', async () => {
    await deletePasskey('p 1', 'secret');
    expect([lastUrl(), lastInit().method]).toEqual(['/api/auth/passkey/p%201', 'DELETE']);
    expect(headers()['x-csrf-token']).toBe('pk-csrf');
    expect(JSON.parse(lastInit().body as string)).toEqual({ currentPassword: 'secret' });
  });

  it('enrollPasskey starts, drives WebAuthn, then finishes', async () => {
    await enrollPasskey('my key');
    expect(callAt(0).url).toBe('/api/auth/passkey/register/start');
    expect(callAt(0).init.method).toBe('POST');
    expect(callAt(1).url).toBe('/api/auth/passkey/register/finish');
    const body = JSON.parse(callAt(1).init.body as string);
    expect(body).toMatchObject({ nickname: 'my key', response: { id: 'reg-cred' } });
  });

  it('loginWithPasskey starts with the email then finishes', async () => {
    await loginWithPasskey('user@x.com');
    expect(callAt(0).url).toBe('/api/auth/passkey/authenticate/start');
    expect(JSON.parse(callAt(0).init.body as string)).toEqual({ email: 'user@x.com' });
    expect(callAt(1).url).toBe('/api/auth/passkey/authenticate/finish');
    expect(JSON.parse(callAt(1).init.body as string)).toMatchObject({ email: 'user@x.com', response: { id: 'auth-cred' } });
  });

  it('generateRecoveryCodes POSTs with csrf', async () => {
    await generateRecoveryCodes();
    expect([lastUrl(), lastInit().method]).toEqual(['/api/auth/passkey/recovery-codes/generate', 'POST']);
    expect(headers()['x-csrf-token']).toBe('pk-csrf');
  });
});

describe('error path', () => {
  it('throws ApiError on non-OK', async () => {
    fetchMock.mockImplementation(() => Promise.resolve(jsonResponse({ error: { code: 'invalid' } }, 400)));
    await expect(listPasskeys()).rejects.toBeInstanceOf(ApiError);
    await expect(listPasskeys()).rejects.toMatchObject({ status: 400, code: 'invalid' });
  });
});
