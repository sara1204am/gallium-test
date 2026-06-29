import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mockLogger = { info: vi.fn(), warn: vi.fn(), error: vi.fn(), child: vi.fn().mockReturnThis() };
const mockCtx = { requestId: 'r', ip: '127.0.0.1', prisma: {}, redis: {}, logger: mockLogger };

vi.mock('@/server/http/context', () => ({
  buildContext: vi.fn(() => mockCtx),
  extractIp: vi.fn(() => '127.0.0.1'),
}));

const checkSignupRate = vi.fn();
vi.mock('@/server/auth/rate-limit', () => ({
  checkSignupRate: (...a: unknown[]) => checkSignupRate(...a),
}));

const signup = vi.fn();
vi.mock('@/server/services/auth.service', () => ({ signup: (...a: unknown[]) => signup(...a) }));

const generateRefreshToken = vi.fn();
vi.mock('@/server/services/auth-refresh.service', () => ({
  generateRefreshToken: (...a: unknown[]) => generateRefreshToken(...a),
}));

async function callPost(body: unknown): Promise<Response> {
  const { POST } = await import('./route');
  const req = new NextRequest('http://localhost/api/auth/signup', {
    method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json' },
  });
  return POST(req);
}

const goodBody = { email: 'new@example.com', password: 'Password123!' };

describe('POST /api/auth/signup', () => {
  beforeEach(() => {
    checkSignupRate.mockReset().mockResolvedValue(undefined);
    signup.mockReset().mockResolvedValue({
      user: { id: 'user-1', email: 'new@example.com' },
      tokens: { access: 'access-jwt', csrf: 'csrf-token' },
    });
    generateRefreshToken.mockReset().mockResolvedValue({
      token: 'opaque-refresh', expiresAt: new Date(Date.now() + 86400_000),
    });
  });

  it('creates the user and issues the cookie trio (201)', async () => {
    const res = await callPost(goodBody);
    expect(res.status).toBe(201);
    expect(await res.json()).toEqual({ user: { id: 'user-1', email: 'new@example.com' } });
    const setCookie = res.headers.get('set-cookie') ?? '';
    expect(setCookie).toContain('ga10_token=');
    expect(setCookie).toContain('ga10_refresh=');
    expect(setCookie).toContain('ga10_csrf=');
  });

  it('rejects an invalid body with 400 and never touches the rate limiter', async () => {
    const res = await callPost({ email: 'not-an-email', password: 'x' });
    expect(res.status).toBe(400);
    expect(checkSignupRate).not.toHaveBeenCalled();
    expect(signup).not.toHaveBeenCalled();
  });

  it('maps a service ConflictError to 409', async () => {
    const { ConflictError } = await import('@/server/http/errors');
    signup.mockRejectedValueOnce(new ConflictError('email_taken'));
    expect((await callPost(goodBody)).status).toBe(409);
  });

  it('maps an unexpected error to 500', async () => {
    signup.mockRejectedValueOnce(new Error('db down'));
    expect((await callPost(goodBody)).status).toBe(500);
  });
});
