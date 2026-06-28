import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mockLogger = { info: vi.fn(), warn: vi.fn(), error: vi.fn(), child: vi.fn().mockReturnThis() };
const mockCtx = { requestId: 'r', ip: '127.0.0.1', prisma: {}, redis: {}, logger: mockLogger };

vi.mock('@/server/http/context', () => ({
  buildContext: vi.fn(() => mockCtx),
  extractIp: vi.fn(() => '127.0.0.1'),
}));

const resetPassword = vi.fn();
vi.mock('@/server/services/password-reset.service', () => ({
  resetPassword: (...a: unknown[]) => resetPassword(...a),
}));

const TOKEN = 'a'.repeat(64);
async function callPost(body: unknown): Promise<Response> {
  const { POST } = await import('./route');
  const req = new NextRequest('http://localhost/api/auth/reset-password', {
    method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json' },
  });
  return POST(req);
}

const goodBody = { token: TOKEN, password: 'Password123!' };

describe('POST /api/auth/reset-password', () => {
  beforeEach(() => {
    resetPassword.mockReset().mockResolvedValue({
      user: { id: 'user-1' },
      tokens: { access: 'a', refresh: 'r', csrf: 'c' },
    });
  });

  it('resets and issues the cookie trio (200)', async () => {
    const res = await callPost(goodBody);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ user: { id: 'user-1' } });
    const setCookie = res.headers.get('set-cookie') ?? '';
    expect(setCookie).toContain('ga10_token=');
    expect(setCookie).toContain('ga10_refresh=');
    expect(setCookie).toContain('ga10_csrf=');
  });

  it('rejects a too-short token with 400', async () => {
    const res = await callPost({ token: 'short', password: 'Password123!' });
    expect(res.status).toBe(400);
    expect(resetPassword).not.toHaveBeenCalled();
  });

  it('maps a service UnauthorizedError (bad token) to 401', async () => {
    const { UnauthorizedError } = await import('@/server/http/errors');
    resetPassword.mockRejectedValueOnce(new UnauthorizedError('invalid_token'));
    expect((await callPost(goodBody)).status).toBe(401);
  });

  it('maps an unexpected error to 500', async () => {
    resetPassword.mockRejectedValueOnce(new Error('boom'));
    expect((await callPost(goodBody)).status).toBe(500);
  });
});
