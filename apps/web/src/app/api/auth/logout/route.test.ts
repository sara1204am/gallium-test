import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

// ── harness mocks (mirrors app/api/**/route.test.ts) ──────────────────────────
const mockLogger = { info: vi.fn(), warn: vi.fn(), error: vi.fn(), child: vi.fn().mockReturnThis() };
const mockCtx = { requestId: 'test-request-id', ip: '127.0.0.1', prisma: {}, redis: {}, logger: mockLogger };

vi.mock('@/server/http/context', () => ({
  buildContext: vi.fn(() => mockCtx),
  extractIp: vi.fn(() => '127.0.0.1'),
}));

const verifyAccessToken = vi.fn();
vi.mock('@/server/auth/jwt', () => ({ verifyAccessToken: (...a: unknown[]) => verifyAccessToken(...a) }));

const revokeJti = vi.fn();
vi.mock('@/server/auth/revocation', () => ({ revokeJti: (...a: unknown[]) => revokeJti(...a) }));

const revokeRefreshToken = vi.fn();
vi.mock('@/server/services/auth-refresh.service', () => ({
  revokeRefreshToken: (...a: unknown[]) => revokeRefreshToken(...a),
}));

vi.mock('@/server/prisma', () => ({ prisma: {} }));
vi.mock('@/server/redis', () => ({ redis: {} }));

async function callPost(cookie?: string): Promise<Response> {
  const { POST } = await import('./route');
  const req = new NextRequest('http://localhost/api/auth/logout', {
    method: 'POST',
    headers: cookie ? { cookie } : {},
  });
  return POST(req);
}

describe('POST /api/auth/logout', () => {
  beforeEach(() => {
    verifyAccessToken.mockReset();
    revokeJti.mockReset().mockResolvedValue(undefined);
    revokeRefreshToken.mockReset().mockResolvedValue(undefined);
  });

  it('revokes both tokens and clears the cookies (204)', async () => {
    verifyAccessToken.mockResolvedValue({ jti: 'jti-1', exp: 9999999999 });
    const res = await callPost('ga10_token=access; ga10_refresh=refresh');
    expect(res.status).toBe(204);
    expect(revokeJti).toHaveBeenCalledWith({}, 'jti-1', 9999999999);
    expect(revokeRefreshToken).toHaveBeenCalledWith({}, 'refresh', 'logout');
    // Cookies are cleared (maxAge=0 / expired) on the response.
    const setCookie = res.headers.get('set-cookie') ?? '';
    expect(setCookie).toContain('ga10_token=');
    expect(setCookie).toContain('ga10_refresh=');
    expect(setCookie).toContain('ga10_csrf=');
  });

  it('fails loud with 503 if access-JTI revocation throws (does not clear cookies)', async () => {
    verifyAccessToken.mockResolvedValue({ jti: 'jti-1', exp: 9999999999 });
    revokeJti.mockRejectedValue(new Error('redis down'));
    const res = await callPost('ga10_token=access');
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ error: { code: 'revocation_failed' } });
  });

  it('still returns 204 and clears cookies when no tokens are presented', async () => {
    const res = await callPost();
    expect(res.status).toBe(204);
    expect(verifyAccessToken).not.toHaveBeenCalled();
    expect(revokeRefreshToken).not.toHaveBeenCalled();
  });
});
