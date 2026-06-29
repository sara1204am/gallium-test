import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mockLogger = { info: vi.fn(), warn: vi.fn(), error: vi.fn(), child: vi.fn().mockReturnThis() };
const mockCtx = { requestId: 'r', ip: '127.0.0.1', prisma: {}, redis: {}, logger: mockLogger };

vi.mock('@/server/http/context', () => ({
  buildContext: vi.fn(() => mockCtx),
  extractIp: vi.fn(() => '127.0.0.1'),
}));

const consumeRateLimit = vi.fn();
vi.mock('@/server/http/rate-limit', () => ({
  consumeRateLimit: (...a: unknown[]) => consumeRateLimit(...a),
}));

const rotateRefreshToken = vi.fn();
class CompromiseDetectedError extends Error {}
vi.mock('@/server/services/auth-refresh.service', () => ({
  rotateRefreshToken: (...a: unknown[]) => rotateRefreshToken(...a),
  CompromiseDetectedError,
}));

const issueAccessForUser = vi.fn();
vi.mock('@/server/services/auth.service', () => ({
  issueAccessForUser: (...a: unknown[]) => issueAccessForUser(...a),
}));

function reqWithRefresh(cookie = 'opaque-refresh'): NextRequest {
  const req = new NextRequest('http://localhost/api/auth/refresh', { method: 'POST' });
  if (cookie) req.cookies.set('ga10_refresh', cookie);
  return req;
}

async function callPost(req: NextRequest): Promise<Response> {
  const { POST } = await import('./route');
  return POST(req);
}

describe('POST /api/auth/refresh', () => {
  beforeEach(() => {
    consumeRateLimit.mockReset().mockResolvedValue(undefined);
    rotateRefreshToken.mockReset().mockResolvedValue({
      userId: 'user-1', token: 'rotated', expiresAt: new Date(Date.now() + 86400_000),
    });
    issueAccessForUser.mockReset().mockResolvedValue({
      user: { id: 'user-1' }, access: 'access-jwt', csrf: 'csrf-token',
    });
  });

  it('rotates the token and re-issues the cookie trio (200)', async () => {
    const res = await callPost(reqWithRefresh());
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ user: { id: 'user-1' } });
    const setCookie = res.headers.get('set-cookie') ?? '';
    expect(setCookie).toContain('ga10_token=');
    expect(setCookie).toContain('ga10_refresh=');
    expect(setCookie).toContain('ga10_csrf=');
  });

  it('returns 401 and clears cookies when the refresh cookie is missing', async () => {
    const res = await callPost(reqWithRefresh(''));
    expect(res.status).toBe(401);
    expect(rotateRefreshToken).not.toHaveBeenCalled();
    expect(res.headers.get('set-cookie') ?? '').toContain('ga10_token=');
  });

  it('maps a CompromiseDetectedError to 401 and clears cookies', async () => {
    rotateRefreshToken.mockRejectedValueOnce(new CompromiseDetectedError('reuse'));
    const res = await callPost(reqWithRefresh());
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ error: { code: 'refresh_compromised' } });
  });

  it('maps an unexpected error to 500', async () => {
    rotateRefreshToken.mockRejectedValueOnce(new Error('db down'));
    expect((await callPost(reqWithRefresh())).status).toBe(500);
  });
});
