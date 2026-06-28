import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mockLogger = { info: vi.fn(), warn: vi.fn(), error: vi.fn(), child: vi.fn().mockReturnThis() };
const mockCtx = { requestId: 'r', ip: '127.0.0.1', prisma: {}, redis: {}, logger: mockLogger };

vi.mock('@/server/http/context', () => ({
  buildContext: vi.fn(() => mockCtx),
  extractIp: vi.fn(() => '127.0.0.1'),
}));

const checkPortalVerifyEmailRate = vi.fn();
vi.mock('@/server/auth/rate-limit', () => ({
  checkPortalVerifyEmailRate: (...a: unknown[]) => checkPortalVerifyEmailRate(...a),
}));

const verifyEmail = vi.fn();
vi.mock('@/server/services/portal-auth.service', () => ({
  verifyEmail: (...a: unknown[]) => verifyEmail(...a),
}));

async function callPost(body: unknown): Promise<Response> {
  const { POST } = await import('./route');
  const req = new NextRequest('http://localhost/api/portal/verify-email', {
    method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json' },
  });
  return POST(req);
}

describe('POST /api/portal/verify-email', () => {
  beforeEach(() => {
    checkPortalVerifyEmailRate.mockReset().mockResolvedValue(undefined);
    verifyEmail.mockReset().mockResolvedValue(undefined);
  });

  it('verifies the token (200)', async () => {
    const res = await callPost({ token: 'ABC123' });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
    expect(verifyEmail).toHaveBeenCalledWith(mockCtx, 'ABC123');
  });

  it('rejects a too-short token with 400', async () => {
    const res = await callPost({ token: 'ab' });
    expect(res.status).toBe(400);
    expect(checkPortalVerifyEmailRate).not.toHaveBeenCalled();
  });

  it('maps a service UnauthorizedError (bad token) to 401', async () => {
    const { UnauthorizedError } = await import('@/server/http/errors');
    verifyEmail.mockRejectedValueOnce(new UnauthorizedError('invalid_token'));
    expect((await callPost({ token: 'ABC123' })).status).toBe(401);
  });

  it('maps an unexpected error to 500', async () => {
    verifyEmail.mockRejectedValueOnce(new Error('boom'));
    expect((await callPost({ token: 'ABC123' })).status).toBe(500);
  });
});
