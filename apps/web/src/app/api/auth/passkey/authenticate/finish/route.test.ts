import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mockLogger = { info: vi.fn(), warn: vi.fn(), error: vi.fn(), child: vi.fn().mockReturnThis() };
const mockCtx = { requestId: 'r', ip: '127.0.0.1', prisma: {}, redis: {}, logger: mockLogger };

vi.mock('@/server/http/context', () => ({
  buildContext: vi.fn(() => mockCtx),
  extractIp: vi.fn(() => '127.0.0.1'),
}));

const checkLoginRate = vi.fn();
const recordLoginFailure = vi.fn();
const resetLoginFailures = vi.fn();
vi.mock('@/server/auth/rate-limit', () => ({
  checkLoginRate: (...a: unknown[]) => checkLoginRate(...a),
  recordLoginFailure: (...a: unknown[]) => recordLoginFailure(...a),
  resetLoginFailures: (...a: unknown[]) => resetLoginFailures(...a),
}));

const finishAuthenticationForEmail = vi.fn();
vi.mock('@/server/services/passkey.service', () => ({
  finishAuthenticationForEmail: (...a: unknown[]) => finishAuthenticationForEmail(...a),
}));

async function callPost(body: unknown): Promise<Response> {
  const { POST } = await import('./route');
  const req = new NextRequest('http://localhost/api/auth/passkey/authenticate/finish', {
    method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json' },
  });
  return POST(req);
}

const goodBody = { email: 'a@example.com', response: { id: 'cred-1' } };

describe('POST /api/auth/passkey/authenticate/finish', () => {
  beforeEach(() => {
    checkLoginRate.mockReset().mockResolvedValue(undefined);
    recordLoginFailure.mockReset().mockResolvedValue(undefined);
    resetLoginFailures.mockReset().mockResolvedValue(undefined);
    finishAuthenticationForEmail.mockReset().mockResolvedValue({
      user: { id: 'user-1' },
      tokens: { access: 'a', refresh: 'r', csrf: 'c' },
    });
  });

  it('authenticates, clears failures and issues the cookie trio (200)', async () => {
    const res = await callPost(goodBody);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ user: { id: 'user-1' } });
    expect(resetLoginFailures).toHaveBeenCalledWith('a@example.com', '127.0.0.1');
    const setCookie = res.headers.get('set-cookie') ?? '';
    expect(setCookie).toContain('ga10_token=');
    expect(setCookie).toContain('ga10_csrf=');
  });

  it('rejects an invalid body with 400 and never rate-limits', async () => {
    const res = await callPost({ email: 'nope' });
    expect(res.status).toBe(400);
    expect(checkLoginRate).not.toHaveBeenCalled();
  });

  it('records a failure and returns 401 on bad assertion', async () => {
    const { UnauthorizedError } = await import('@/server/http/errors');
    finishAuthenticationForEmail.mockRejectedValueOnce(new UnauthorizedError('passkey_invalid'));
    const res = await callPost(goodBody);
    expect(res.status).toBe(401);
    expect(recordLoginFailure).toHaveBeenCalledWith('a@example.com', '127.0.0.1');
    expect(resetLoginFailures).not.toHaveBeenCalled();
  });

  it('maps an unexpected error to 500', async () => {
    finishAuthenticationForEmail.mockRejectedValueOnce(new Error('boom'));
    expect((await callPost(goodBody)).status).toBe(500);
  });
});
