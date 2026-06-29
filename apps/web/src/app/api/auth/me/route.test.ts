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

const isJtiRevoked = vi.fn();
vi.mock('@/server/auth/revocation', () => ({ isJtiRevoked: (...a: unknown[]) => isJtiRevoked(...a) }));

vi.mock('@/server/redis', () => ({ redis: {} }));

const me = vi.fn();
vi.mock('@/server/services/auth.service', () => ({ me: (...a: unknown[]) => me(...a) }));

async function callGet(cookie?: string): Promise<Response> {
  const { GET } = await import('./route');
  const req = new NextRequest('http://localhost/api/auth/me', {
    headers: cookie ? { cookie } : {},
  });
  return GET(req);
}

describe('GET /api/auth/me', () => {
  beforeEach(() => {
    verifyAccessToken.mockReset();
    isJtiRevoked.mockReset().mockResolvedValue(false);
    me.mockReset();
  });

  it('returns the current user for a valid, non-revoked token', async () => {
    verifyAccessToken.mockResolvedValue({ sub: 'user-1', jti: 'jti-1' });
    me.mockResolvedValue({ id: 'user-1', email: 'staff@example.com', roles: ['admin'] });
    const res = await callGet('ga10_token=valid-access');
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ user: { id: 'user-1', email: 'staff@example.com', roles: ['admin'] } });
    expect(me).toHaveBeenCalledWith(mockCtx, 'user-1');
  });

  it('returns 401 when the access cookie is missing (never hits the service)', async () => {
    const res = await callGet();
    expect(res.status).toBe(401);
    expect(verifyAccessToken).not.toHaveBeenCalled();
    expect(me).not.toHaveBeenCalled();
  });

  it('returns 401 when the token jti is revoked', async () => {
    verifyAccessToken.mockResolvedValue({ sub: 'user-1', jti: 'jti-1' });
    isJtiRevoked.mockResolvedValue(true);
    const res = await callGet('ga10_token=revoked-access');
    expect(res.status).toBe(401);
    expect(me).not.toHaveBeenCalled();
  });
});
