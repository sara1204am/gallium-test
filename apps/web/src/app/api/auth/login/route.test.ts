import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

// ── harness mocks (mirrors app/api/**/route.test.ts) ──────────────────────────
const mockLogger = { info: vi.fn(), warn: vi.fn(), error: vi.fn(), child: vi.fn().mockReturnThis() };
const mockCtx = { requestId: 'test-request-id', ip: '127.0.0.1', prisma: {}, redis: {}, logger: mockLogger };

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

const login = vi.fn();
vi.mock('@/server/services/auth.service', () => ({ login: (...a: unknown[]) => login(...a) }));

const generateRefreshToken = vi.fn();
vi.mock('@/server/services/auth-refresh.service', () => ({
  generateRefreshToken: (...a: unknown[]) => generateRefreshToken(...a),
}));

async function callPost(body: unknown): Promise<Response> {
  const { POST } = await import('./route');
  const req = new NextRequest('http://localhost/api/auth/login', {
    method: 'POST',
    body: JSON.stringify(body),
    headers: { 'content-type': 'application/json' },
  });
  return POST(req);
}

const goodCreds = { email: 'staff@example.com', password: 'pw' };

describe('POST /api/auth/login', () => {
  beforeEach(() => {
    checkLoginRate.mockReset().mockResolvedValue(undefined);
    recordLoginFailure.mockReset().mockResolvedValue(undefined);
    resetLoginFailures.mockReset().mockResolvedValue(undefined);
    login.mockReset();
    generateRefreshToken.mockReset().mockResolvedValue({
      token: 'opaque-refresh',
      expiresAt: new Date(Date.now() + 30 * 86400_000),
    });
  });

  it('issues cookies and clears the failure counter on success', async () => {
    login.mockResolvedValue({
      user: { id: 'user-1', email: 'staff@example.com' },
      tokens: { access: 'access-jwt', csrf: 'csrf-token' },
    });
    const res = await callPost(goodCreds);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ user: { id: 'user-1', email: 'staff@example.com' } });
    expect(resetLoginFailures).toHaveBeenCalledWith('staff@example.com', '127.0.0.1');
    expect(recordLoginFailure).not.toHaveBeenCalled();
    // access + opaque refresh + csrf cookies all set on the response.
    const setCookie = res.headers.get('set-cookie') ?? '';
    expect(setCookie).toContain('ga10_token=');
    expect(setCookie).toContain('ga10_refresh=');
    expect(setCookie).toContain('ga10_csrf=');
  });

  it('records a failure and returns 401 on invalid credentials', async () => {
    const { UnauthorizedError } = await import('@/server/http/errors');
    login.mockRejectedValue(new UnauthorizedError('invalid_credentials'));
    const res = await callPost(goodCreds);
    expect(res.status).toBe(401);
    expect(recordLoginFailure).toHaveBeenCalledWith('staff@example.com', '127.0.0.1');
    expect(resetLoginFailures).not.toHaveBeenCalled();
  });

  it('short-circuits with 429 when rate-limited (never authenticates)', async () => {
    const { RateLimitError } = await import('@/server/http/errors');
    checkLoginRate.mockRejectedValue(new RateLimitError(3600));
    const res = await callPost(goodCreds);
    expect(res.status).toBe(429);
    expect(login).not.toHaveBeenCalled();
    expect(recordLoginFailure).not.toHaveBeenCalled();
  });

  it('rejects an invalid body with 400 and never touches the rate limiter', async () => {
    const res = await callPost({ email: 'not-an-email' });
    expect(res.status).toBe(400);
    expect(checkLoginRate).not.toHaveBeenCalled();
    expect(login).not.toHaveBeenCalled();
  });
});
